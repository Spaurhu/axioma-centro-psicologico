'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Calendar, Video, LogOut, Plus, CheckCircle2, ArrowLeft, AlertCircle, CalendarClock, XCircle,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { LogoAxioma } from '@/components/logo-axioma';
import {
  contenedor, btnPrimary, btnSecondary, btnOnDark, btnGhost, tamSm, tamMd,
  card, label, input, modalOverlay, modalWrap, modalCard,
  thClase, tdClase, pastilla, claseEstadoCita, fechaCorta, horaCorta, fechaYmdLocal, horaHmLocal,
  generarHorariosPorPsicologo,
} from '@/lib/ui';

// Superficies de las cards de paquetes
const fondosPaquete = [
  'bg-axioma-100 border-axioma-200',
  'bg-heather border-white/60',
  'bg-white border-axioma-200/70',
];

const MOTIVOS_CONSULTA = [
  { valor: 'Ansiedad y manejo de estrés', especialidadSugerida: 'Psicoterapia Cognitivo-Conductual' },
  { valor: 'Depresión y estado de ánimo', especialidadSugerida: 'Psicoterapia Cognitivo-Conductual' },
  { valor: 'Terapia de Pareja', especialidadSugerida: 'Terapia Familiar y de Pareja' },
  { valor: 'Terapia Infantil y Adolescente', especialidadSugerida: 'Terapia Infantil y Adolescente' },
  { valor: 'Dinámica y conflictos familiares', especialidadSugerida: 'Terapia Sistémica' },
  { valor: 'Evaluación Psicológica integral', especialidadSugerida: 'Evaluación Psicológica' },
  { valor: 'Orientación y bienestar emocional', especialidadSugerida: 'Psicología Clínica General' },
];

export default function PortalPaciente() {
  const router = useRouter();
  const [usuario, setUsuario] = useState<any>(null);
  const [pacienteInfo, setPacienteInfo] = useState<any>(null);
  const [psicologos, setPsicologos] = useState<any[]>([]);
  const [citasExistentes, setCitasExistentes] = useState<any[]>([]);
  const [citasOcupadas, setCitasOcupadas] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorAcceso, setErrorAcceso] = useState<string | null>(null);
  const [mostrarModalCita, setMostrarModalCita] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const confirmacionProcesadaRef = useRef(false);

  const hoyStr = new Date().toISOString().split('T')[0];

  const [formCita, setFormCita] = useState({
    psicologoId: '',
    fecha: hoyStr,
    horarioIndex: '0',
    motivoConsulta: MOTIVOS_CONSULTA[0].valor,
    modalidad: 'PRESENCIAL' as 'PRESENCIAL' | 'VIRTUAL',
  });

  // Estados de Autogestión: Reprogramar y Cancelar
  const [mostrarModalReprogramar, setMostrarModalReprogramar] = useState(false);
  const [citaSeleccionadaReprog, setCitaSeleccionadaReprog] = useState<any>(null);
  const [formReprogramar, setFormReprogramar] = useState({
    fecha: hoyStr,
    horarioIndex: '0',
    motivoReprogramacion: '',
  });

  const [citaParaCancelar, setCitaParaCancelar] = useState<any>(null);
  const [motivoCancelacion, setMotivoCancelacion] = useState('');

  useEffect(() => {
    const confirmarParam =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('confirmarCita')
        : null;

    const usuarioGuardado = localStorage.getItem('axioma_usuario');
    if (!usuarioGuardado) {
      router.push(confirmarParam ? `/login?confirmarCita=${encodeURIComponent(confirmarParam)}` : '/login');
      return;
    }
    const u = JSON.parse(usuarioGuardado);
    if (u.rol !== 'PACIENTE') {
      if (u.rol === 'ADMINISTRADOR') router.push('/panel');
      else if (u.rol === 'PSICOLOGO') router.push('/psicologo');
      else if (u.rol === 'RECEPCIONISTA') router.push('/recepcion');
      else router.push('/login');
      return;
    }
    setUsuario(u);
    cargarDatosPaciente(u, confirmarParam);
  }, []);

  // Cierre accesible de modales con tecla Escape
  useEffect(() => {
    const alPresionarEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || procesando) return;
      if (mostrarModalCita) setMostrarModalCita(false);
      else if (mostrarModalReprogramar) {
        setMostrarModalReprogramar(false);
        setCitaSeleccionadaReprog(null);
      } else if (citaParaCancelar) {
        setCitaParaCancelar(null);
      }
    };
    document.addEventListener('keydown', alPresionarEscape);
    return () => document.removeEventListener('keydown', alPresionarEscape);
  }, [procesando, mostrarModalCita, mostrarModalReprogramar, citaParaCancelar]);

  const cargarDatosPaciente = async (u: any, confirmarCitaQuery?: string | null) => {
    setCargando(true);
    setErrorAcceso(null);
    try {
      const promesas: Promise<any>[] = [
        apiFetch('/psicologos/publico'),
        apiFetch('/citas'),
        apiFetch('/citas/ocupados').catch(() => []),
      ];

      if (u.perfil?.id) {
        promesas.push(apiFetch(`/paquetes/paciente/${u.perfil.id}`).catch(() => []));
      }

      const [dataPsicos, dataCitas, dataOcupados, dataPaquetes] = await Promise.all(promesas);
      setPsicologos(dataPsicos || []);
      setCitasExistentes(dataCitas || []);
      setCitasOcupadas(Array.isArray(dataOcupados) && dataOcupados.length > 0 ? dataOcupados : dataCitas || []);

      setPacienteInfo({
        ...(u.perfil || {}),
        correo: u.correo,
        paquetesPaciente: dataPaquetes || [],
        citas: dataCitas || [],
      });

      // Procesar confirmación automática desde enlace de correo (?confirmarCita=...)
      if (confirmarCitaQuery && !confirmacionProcesadaRef.current) {
        confirmacionProcesadaRef.current = true;
        try {
          await apiFetch(`/citas/${confirmarCitaQuery}/confirmar`, { method: 'PATCH' });
          toast.success('¡Tu asistencia a la cita ha sido confirmada exitosamente!');
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/paciente');
          }
          const [citasActualizadas, ocupadosActualizados] = await Promise.all([
            apiFetch('/citas'),
            apiFetch('/citas/ocupados').catch(() => []),
          ]);
          setCitasExistentes(citasActualizadas || []);
          setCitasOcupadas(
            Array.isArray(ocupadosActualizados) && ocupadosActualizados.length > 0
              ? ocupadosActualizados
              : citasActualizadas || [],
          );
          setPacienteInfo((prev: any) => ({
            ...(prev || {}),
            citas: citasActualizadas || [],
          }));
        } catch (errConfirm: any) {
          toast.error(errConfirm.message || 'No se pudo confirmar la cita desde el enlace.');
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/paciente');
          }
        }
      }
    } catch (err: any) {
      console.error('Error cargando portal paciente:', err);
      if (err.status === 403 || err.message?.includes('denegado')) {
        setErrorAcceso('Algunos datos clínicos requieren permisos específicos. Mostrando la información disponible.');
      } else {
        setErrorAcceso('No se pudieron sincronizar todos los datos.');
      }
    } finally {
      setCargando(false);
    }
  };

  const cerrarSesion = () => {
    localStorage.removeItem('axioma_token');
    localStorage.removeItem('axioma_usuario');
    router.push('/');
  };

  const obtenerPsicologoPorId = (psicologoId?: string) =>
    psicologos.find((p) => p.id === psicologoId);

  const generarHorariosDisponibles = (fechaStr: string, psicologoId?: string) => {
    const psi = psicologoId ? obtenerPsicologoPorId(psicologoId) : undefined;
    return generarHorariosPorPsicologo(fechaStr, psi);
  };

  // Helper: Comprobar si un slot está ocupado por el psicólogo en esa fecha (sin exponer PII de otros pacientes)
  const esSlotOcupado = (psicologoId: string, fecha: string, horaInicioStr: string, excludeCitaId?: string) => {
    if (!psicologoId || !fecha || !horaInicioStr) return false;
    const fuente = citasOcupadas.length > 0 ? citasOcupadas : citasExistentes;
    return fuente.some((c) => {
      if (c.estado === 'CANCELADA' || c.estado === 'REPROGRAMADA') return false;
      if (excludeCitaId && c.id === excludeCitaId) return false;
      if (c.psicologoId !== psicologoId) return false;
      const cFechaLocal = fechaYmdLocal(c.fechaHoraInicio);
      const cHoraLocal = horaHmLocal(c.fechaHoraInicio);
      return cFechaLocal === fecha && cHoraLocal === horaInicioStr;
    });
  };

  const esHorarioPasado = (fecha: string, horaInicioStr: string) => {
    if (!fecha || !horaInicioStr) return false;
    const slotDate = new Date(`${fecha}T${horaInicioStr}:00`);
    return slotDate < new Date();
  };

  const primerHorarioDisponibleIndex = (psicologoId: string, fecha: string, excludeCitaId?: string) => {
    const bloques = generarHorariosDisponibles(fecha, psicologoId);
    const idx = bloques.findIndex(
      (h) => !esHorarioPasado(fecha, h.inicio) && !esSlotOcupado(psicologoId, fecha, h.inicio, excludeCitaId)
    );
    return idx >= 0 ? String(idx) : '0';
  };

  const handleAgendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pacienteInfo?.id || procesando) return;

    const psicologoFinalId = psicologoVinculadoId || formCita.psicologoId;
    const bloques = generarHorariosDisponibles(formCita.fecha, psicologoFinalId);
    const bloque = bloques[parseInt(formCita.horarioIndex)] || bloques[0];
    if (!bloque) {
      toast.warning('La fecha seleccionada no tiene horarios disponibles con el psicólogo elegido.');
      return;
    }

    const fechaHoraInicio = `${formCita.fecha}T${bloque.inicio}:00`;
    const fechaHoraFin = `${formCita.fecha}T${bloque.fin}:00`;

    if (new Date(fechaHoraInicio) < new Date()) {
      toast.warning('No se puede agendar una cita en una fecha u hora pasada.');
      return;
    }

    if (esSlotOcupado(psicologoFinalId, formCita.fecha, bloque.inicio)) {
      toast.warning('El horario seleccionado ya se encuentra ocupado con ese psicólogo.');
      return;
    }

    setProcesando(true);
    try {
      await apiFetch('/citas', {
        method: 'POST',
        body: JSON.stringify({
          pacienteId: pacienteInfo.id,
          psicologoId: psicologoFinalId,
          fechaHoraInicio,
          fechaHoraFin,
          motivoConsulta: formCita.motivoConsulta || 'Consulta terapéutica',
          tipoCita: tienePaqueteActivo ? 'TERAPIA' : 'EVALUACION',
          modalidad: formCita.modalidad,
        }),
      });
      toast.success('¡Cita agendada con éxito en el sistema!');
      setMostrarModalCita(false);
      setFormCita({
        psicologoId: '',
        fecha: hoyStr,
        horarioIndex: '0',
        motivoConsulta: MOTIVOS_CONSULTA[0].valor,
        modalidad: 'PRESENCIAL',
      });
      cargarDatosPaciente(usuario);
    } catch (err: any) {
      toast.error(err.message || 'Error al agendar cita');
    } finally {
      setProcesando(false);
    }
  };

  const handleConfirmarCitaManual = async (cita: any) => {
    if (procesando) return;
    setProcesando(true);
    try {
      await apiFetch(`/citas/${cita.id}/confirmar`, { method: 'PATCH' });
      toast.success('¡Asistencia confirmada exitosamente!');
      await cargarDatosPaciente(usuario);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo confirmar la cita');
    } finally {
      setProcesando(false);
    }
  };

  const abrirModalReprogramar = (cita: any) => {
    const fechaCita = fechaYmdLocal(cita.fechaHoraInicio);
    const fechaInicial = fechaCita >= hoyStr ? fechaCita : hoyStr;
    setCitaSeleccionadaReprog(cita);
    setFormReprogramar({
      fecha: fechaInicial,
      horarioIndex: primerHorarioDisponibleIndex(cita.psicologoId, fechaInicial, cita.id),
      motivoReprogramacion: '',
    });
    setMostrarModalReprogramar(true);
  };

  const handleReprogramarCita = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!citaSeleccionadaReprog || procesando) return;

    const bloques = generarHorariosDisponibles(formReprogramar.fecha, citaSeleccionadaReprog.psicologoId);
    const bloque = bloques[parseInt(formReprogramar.horarioIndex)] || bloques[0];
    if (!bloque) {
      toast.warning('La fecha seleccionada no tiene horarios disponibles con tu terapeuta.');
      return;
    }

    const nuevaFechaHoraInicio = `${formReprogramar.fecha}T${bloque.inicio}:00`;
    const nuevaFechaHoraFin = `${formReprogramar.fecha}T${bloque.fin}:00`;

    if (new Date(nuevaFechaHoraInicio) < new Date()) {
      toast.warning('No se puede reprogramar la cita a una fecha u hora pasada.');
      return;
    }

    if (esSlotOcupado(citaSeleccionadaReprog.psicologoId, formReprogramar.fecha, bloque.inicio, citaSeleccionadaReprog.id)) {
      toast.warning('El horario seleccionado ya está reservado por otra consulta.');
      return;
    }

    setProcesando(true);
    try {
      await apiFetch(`/citas/${citaSeleccionadaReprog.id}/reprogramar`, {
        method: 'PUT',
        body: JSON.stringify({
          nuevaFechaHoraInicio,
          nuevaFechaHoraFin,
          motivoReprogramacion: formReprogramar.motivoReprogramacion || 'Reprogramación por el paciente',
        }),
      });
      toast.success('Cita reprogramada exitosamente.');
      setMostrarModalReprogramar(false);
      setCitaSeleccionadaReprog(null);
      await cargarDatosPaciente(usuario);
    } catch (err: any) {
      toast.error(err.message || 'Error al reprogramar la cita');
    } finally {
      setProcesando(false);
    }
  };

  const handleConfirmarCancelacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!citaParaCancelar || procesando) return;
    setProcesando(true);
    try {
      await apiFetch(`/citas/${citaParaCancelar.id}/cancelar`, {
        method: 'PATCH',
        body: JSON.stringify({
          motivo: motivoCancelacion.trim() || 'Cancelada por el paciente desde su portal',
        }),
      });
      toast.success('Cita cancelada correctamente.');
      setCitaParaCancelar(null);
      setMotivoCancelacion('');
      await cargarDatosPaciente(usuario);
    } catch (err: any) {
      toast.error(err.message || 'Error al cancelar la cita');
    } finally {
      setProcesando(false);
    }
  };

  const paquetes: any[] = pacienteInfo?.paquetesPaciente ?? [];
  const citas: any[] = pacienteInfo?.citas ?? [];

  const paqueteActivo = paquetes.find(
    (p) =>
      p.estado === 'ACTIVO' &&
      p.sesionesRestantes > 0 &&
      (!p.fechaExpiracion || new Date(p.fechaExpiracion) >= new Date()),
  );
  const tienePaqueteActivo = Boolean(paqueteActivo);
  const psicologoVinculadoId = paqueteActivo?.psicologoId || '';
  const tieneEvaluacionPendiente = citas.some(
    (c) =>
      c.tipoCita === 'EVALUACION' &&
      (c.estado === 'PROGRAMADA' || c.estado === 'CONFIRMADA' || c.estado === 'ATENDIDA'),
  );
  const bloquearReservaPorEvaluacion = !tienePaqueteActivo && tieneEvaluacionPendiente;
  const psicologoActivoIdModal = psicologoVinculadoId || formCita.psicologoId;
  const bloquesModalCita = generarHorariosDisponibles(formCita.fecha, psicologoActivoIdModal);
  const bloquesModalReprog = citaSeleccionadaReprog
    ? generarHorariosDisponibles(formReprogramar.fecha, citaSeleccionadaReprog.psicologoId)
    : [];

  return (
    <div className="min-h-screen bg-axioma-50 font-sans text-axiomaText-ink antialiased selection:bg-axioma-200">

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-axioma-200/80 bg-axioma-50/90 backdrop-blur-md">
        <div className={`${contenedor} flex items-center justify-between py-3.5`}>
          <div className="flex items-center gap-4">
            <LogoAxioma subtitulo="Portal del paciente" />
            <Link href="/" className={`${btnGhost} ${tamSm} hidden sm:inline-flex`}>
              <ArrowLeft className="h-4 w-4" />
              <span>Volver al inicio</span>
            </Link>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <span className="block text-sm font-semibold text-axiomaText-ink">
                {pacienteInfo?.nombres || usuario?.correo}
              </span>
              <span className="text-xs text-axiomaText-soft">Paciente activo</span>
            </div>
            <button onClick={cerrarSesion} className={`${btnSecondary} ${tamSm}`}>
              <LogOut className="h-4 w-4" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>

      <main className={`${contenedor} animate-fade-in space-y-10 py-8 motion-reduce:animate-none lg:py-10`}>
        {errorAcceso && (
          <div className="flex items-center gap-3 rounded-card border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
            <span>{errorAcceso}</span>
          </div>
        )}

        {/* Bienvenida y acción principal */}
        <section className="rounded-card bg-axioma-900 p-6 text-white shadow-panel sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="font-display text-3xl font-medium tracking-heading sm:text-4xl">
                Hola, {pacienteInfo?.nombres || 'Paciente'}
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-axioma-100">
                Control de sesiones, paquete terapéutico y citas agendadas
              </p>
              {pacienteInfo?.dni && (
                <p className="mt-1 text-xs tabular-nums text-axioma-200">DNI: {pacienteInfo.dni}</p>
              )}
            </div>

            <div className="flex flex-col items-start sm:items-end gap-1.5">
              <button
                onClick={() => {
                  if (usuario?.rol !== 'PACIENTE') {
                    toast.error('Solo pacientes pueden agendar consultas desde este portal.');
                    return;
                  }
                  if (bloquearReservaPorEvaluacion) {
                    toast.warning('Ya tienes tu sesión de evaluación. Para continuar tu tratamiento, adquiere un paquete en recepción.');
                    return;
                  }
                  const psiIdInicial = paqueteActivo?.psicologoId || formCita.psicologoId;
                  setFormCita((prev) => ({
                    ...prev,
                    psicologoId: psiIdInicial,
                    horarioIndex: primerHorarioDisponibleIndex(psiIdInicial, prev.fecha),
                    modalidad: 'PRESENCIAL',
                  }));
                  setMostrarModalCita(true);
                }}
                disabled={usuario?.rol !== 'PACIENTE' || bloquearReservaPorEvaluacion}
                title="Reservar nueva cita"
                className={`${btnOnDark} ${tamMd} self-start sm:self-auto disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <Plus className="h-4 w-4" />
                <span>Reservar nueva cita</span>
              </button>
              {!tienePaqueteActivo && (
                <span className="text-xs text-amber-200 font-medium">
                  {tieneEvaluacionPendiente
                    ? 'Ya tienes tu sesión de evaluación. Para continuar tu tratamiento, adquiere un paquete en recepción.'
                    : paquetes.some((p) => p.estado === 'VENCIDO' || (p.fechaExpiracion && new Date(p.fechaExpiracion) < new Date()))
                    ? 'Tu paquete ha expirado. Comunícate con recepción para renovar.'
                    : 'Disponible para agendar tu sesión de EVALUACIÓN inicial'}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Sección: Mis Paquetes de Sesiones */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-medium tracking-heading text-axiomaText-ink sm:text-2xl">
              Mis paquetes terapéuticos
            </h2>
            <span className="text-xs font-semibold text-axioma-700">
              {paquetes.filter((p) => p.estado === 'ACTIVO').length} activo(s)
            </span>
          </div>

          {paquetes.length === 0 ? (
            <div className={`${card} p-8 text-center text-axiomaText-soft`}>
              No cuentas con paquetes de sesiones activos actualmente.
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {paquetes.map((p, idx) => {
                const esVencido =
                  p.estado === 'VENCIDO' ||
                  (p.estado === 'ACTIVO' && p.fechaExpiracion && new Date(p.fechaExpiracion) < new Date());

                return (
                  <div
                    key={p.id}
                    className={`rounded-card border p-6 shadow-card transition-shadow hover:shadow-cardHover ${fondosPaquete[idx % fondosPaquete.length]}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-lg font-medium tracking-heading text-axiomaText-ink">
                          {p.paquete?.nombre || 'Paquete Terapéutico'}
                        </h3>
                        <p className="mt-0.5 text-xs text-axiomaText-soft">
                          Comprado el {fechaCorta(p.fechaCompra)}
                          {p.fechaExpiracion && ` • Vence el ${fechaCorta(p.fechaExpiracion)}`}
                        </p>
                      </div>
                      <span
                        className={`${pastilla} ${
                          esVencido
                            ? 'bg-rose-100 text-rose-800 border border-rose-300 font-semibold'
                            : p.estado === 'ACTIVO'
                            ? 'bg-axioma-700 text-white'
                            : p.estado === 'PENDIENTE_PAGO'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300 font-semibold'
                            : 'bg-axioma-200 text-axioma-800'
                        }`}
                      >
                        {esVencido ? 'VENCIDO' : p.estado === 'PENDIENTE_PAGO' ? 'PENDIENTE DE PAGO' : p.estado}
                      </span>
                    </div>

                    {esVencido && (
                      <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-rose-50 p-3 ring-1 ring-rose-200 text-xs text-rose-900">
                        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                        <div>
                          <p className="font-semibold text-rose-950">Paquete Expirado</p>
                          <p className="mt-0.5 text-rose-800">
                            La vigencia de este paquete ha vencido. Por favor, adquiera o renueve un paquete para continuar sus sesiones.
                          </p>
                        </div>
                      </div>
                    )}

                    {p.estado === 'PENDIENTE_PAGO' && (
                      <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-300 text-xs text-amber-900">
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                        <div>
                          <p className="font-semibold text-amber-950">Confirmación de Pago Requerida</p>
                          <p className="mt-0.5 text-amber-800">Tu paquete está pendiente de confirmación de pago. Por favor, acércate a recepción.</p>
                        </div>
                      </div>
                    )}

                    {!esVencido && p.estado === 'ACTIVO' && p.sesionesRestantes > 0 && p.sesionesRestantes <= 2 && (
                      <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-300 text-xs text-amber-900">
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                        <div>
                          <p className="font-semibold text-amber-950">
                            ¡Atención! Queda{p.sesionesRestantes === 1 ? '' : 'n'} {p.sesionesRestantes} sesión{p.sesionesRestantes === 1 ? '' : 'es'} disponible{p.sesionesRestantes === 1 ? '' : 's'}
                          </p>
                          <p className="mt-0.5 text-amber-800">
                            Tu paquete está próximo a agotarse (RN-09). Coordina tu renovación en recepción para asegurar la continuidad de tu tratamiento.
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="mt-6 flex items-baseline justify-between">
                      <div>
                        <span className="font-display text-4xl font-medium tracking-heading text-axiomaText-ink">
                          {p.sesionesRestantes}
                        </span>
                        <span className="ml-1 text-sm text-axiomaText-soft">
                          / {p.sesionesTotales} restantes
                        </span>
                      </div>
                      <span className="text-xs tabular-nums text-axiomaText-soft">
                        {p.sesionesConsumidas} consumidas
                      </span>
                    </div>

                    {/* Barra de progreso */}
                    <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-axioma-900/10">
                      <div
                        className="h-full rounded-full bg-axioma-700 transition-[width] duration-300"
                        style={{
                          width: `${Math.round((p.sesionesConsumidas / p.sesionesTotales) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Sección: Mis Citas Programadas e Historial */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-medium tracking-heading text-axiomaText-ink sm:text-2xl">
              Historial y próximas consultas
            </h2>
            <span className="text-xs text-axiomaText-soft">{citas.length} registradas</span>
          </div>

          <div className={`${card} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm text-axiomaText-soft">
                <thead className="border-b border-axioma-100 bg-axioma-50">
                  <tr>
                    <th className={thClase}>Fecha y hora</th>
                    <th className={thClase}>Terapeuta</th>
                    <th className={thClase}>Modalidad / Sala</th>
                    <th className={thClase}>Motivo</th>
                    <th className={thClase}>Estado</th>
                    <th className={`${thClase} text-right`}>Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-axioma-100">
                  {citas.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-axiomaText-soft">
                        {cargando ? 'Cargando información...' : 'No tienes citas registradas en tu historial.'}
                      </td>
                    </tr>
                  ) : (
                    citas.map((c) => {
                      const esActiva = c.estado === 'PROGRAMADA' || c.estado === 'CONFIRMADA';
                      const msRestantes = new Date(c.fechaHoraInicio).getTime() - Date.now();
                      const esFutura = msRestantes > 0;
                      const puedeReprogramar = esActiva && msRestantes >= 24 * 60 * 60 * 1000;
                      const esVirtual = c.modalidad === 'VIRTUAL';

                      return (
                        <tr key={c.id} className="transition-colors hover:bg-axioma-50">
                          <td className={tdClase}>
                            <p className="font-medium text-axiomaText-ink">{fechaCorta(c.fechaHoraInicio)}</p>
                            <span className="text-xs tabular-nums text-axiomaText-soft">
                              {horaCorta(c.fechaHoraInicio)} - {horaCorta(c.fechaHoraFin)}
                            </span>
                          </td>
                          <td className={tdClase}>
                            <p className="font-semibold text-axiomaText-ink">
                              {c.psicologo?.nombres} {c.psicologo?.apellidos}
                            </p>
                            <span className="text-xs text-axiomaText-soft">
                              {c.psicologo?.especialidad || 'Psicología Clínica'}
                            </span>
                          </td>
                          <td className={tdClase}>
                            <div className="flex flex-col items-start gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-tag px-2.5 py-0.5 text-xs font-semibold ${
                                  esVirtual
                                    ? 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200'
                                    : 'bg-axioma-100 text-axioma-800'
                                }`}
                              >
                                {esVirtual ? '📹 Virtual' : '🏢 Presencial'}
                              </span>
                              {esVirtual && c.enlaceVideo && esActiva && (
                                <a
                                  href={c.enlaceVideo}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-button bg-indigo-600 px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                                >
                                  <Video className="h-3.5 w-3.5" />
                                  <span>Unirse a Meet</span>
                                </a>
                              )}
                              {esVirtual && !c.enlaceVideo && esActiva && (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200">
                                  Enlace Meet pendiente
                                </span>
                              )}
                            </div>
                          </td>
                          <td className={tdClase}>
                            <span className="line-clamp-1">{c.motivoConsulta || 'Consulta general'}</span>
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-axioma-700">
                              {c.tipoCita || 'TERAPIA'}
                            </span>
                          </td>
                          <td className={tdClase}>
                            <span className={`${pastilla} ${claseEstadoCita(c.estado)}`}>
                              {c.estado}
                            </span>
                          </td>
                          <td className={`${tdClase} text-right`}>
                            {esActiva && esFutura ? (
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {c.estado === 'PROGRAMADA' && (
                                  <button
                                    type="button"
                                    disabled={procesando}
                                    onClick={() => handleConfirmarCitaManual(c)}
                                    title="Confirmar mi asistencia a esta sesión"
                                    className="inline-flex items-center gap-1 rounded-button border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 transition hover:bg-teal-100 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Confirmar</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={procesando || !puedeReprogramar}
                                  onClick={() => abrirModalReprogramar(c)}
                                  title={
                                    puedeReprogramar
                                      ? 'Cambiar fecha u horario (con al menos 24h de anticipación)'
                                      : 'Solo se puede reprogramar con al menos 24 horas de anticipación'
                                  }
                                  className={`${btnSecondary} px-2.5 py-1 text-xs disabled:opacity-45 disabled:cursor-not-allowed`}
                                >
                                  <CalendarClock className="h-3.5 w-3.5" />
                                  <span>Reprogramar</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={procesando}
                                  onClick={() => {
                                    setCitaParaCancelar(c);
                                    setMotivoCancelacion('');
                                  }}
                                  title="Cancelar cita"
                                  className="inline-flex items-center gap-1 rounded-button border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Cancelar</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-axiomaText-soft">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      {/* Modal 1: Reservar Cita con Calendario + Grid de Botones */}
      {mostrarModalCita && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-2xl max-h-[92vh] overflow-y-auto`} role="dialog" aria-modal="true" aria-labelledby="titulo-modal">
              <h3 id="titulo-modal" className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Reservar consulta psicológica
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-axiomaText-soft">
                Horario de atención: Lun-Vie (9am a 6pm) y Sáb (9am a 1pm). Sesiones de 50 minutos.
              </p>

              {paqueteActivo ? (
                <div className="mt-3 rounded-card-sm border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium leading-relaxed text-emerald-900">
                  🎟️ Tienes un paquete activo: {paqueteActivo.paquete?.nombre || 'Paquete terapéutico'} - {paqueteActivo.sesionesRestantes} sesiones restantes. Al agendar esta cita, se consumirá 1 sesión al momento de la atención.
                </div>
              ) : (
                <div className="mt-3 rounded-card-sm border border-amber-300 bg-amber-50 p-3 text-xs font-medium leading-relaxed text-amber-900">
                  📋 Esta será tu sesión de EVALUACIÓN inicial. El costo es de S/ 80 y se paga en recepción. El psicólogo definirá tu plan de tratamiento.
                </div>
              )}

              <form onSubmit={handleAgendar} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="motivo" className={label}>
                    1. ¿Cuál es tu motivo principal de consulta?
                  </label>
                  <select
                    id="motivo"
                    required
                    value={formCita.motivoConsulta}
                    onChange={(e) => {
                      const nuevoMotivo = e.target.value;
                      const configMotivo = MOTIVOS_CONSULTA.find((m) => m.valor === nuevoMotivo);
                      const psicologoSugerido = configMotivo
                        ? psicologos.find((p) =>
                            p.especialidad?.toLowerCase().includes(configMotivo.especialidadSugerida.toLowerCase())
                          )
                        : null;
                      const nuevoPsiId = psicologoVinculadoId
                        ? psicologoVinculadoId
                        : psicologoSugerido
                          ? psicologoSugerido.id
                          : formCita.psicologoId;
                      setFormCita({
                        ...formCita,
                        motivoConsulta: nuevoMotivo,
                        psicologoId: nuevoPsiId,
                        horarioIndex: primerHorarioDisponibleIndex(nuevoPsiId, formCita.fecha),
                      });
                    }}
                    className={input}
                  >
                    {MOTIVOS_CONSULTA.map((m) => (
                      <option key={m.valor} value={m.valor}>
                        {m.valor}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="psicologoId" className={label}>
                    2. Psicólogo especialista
                  </label>
                  <select
                    id="psicologoId"
                    required
                    disabled={Boolean(psicologoVinculadoId)}
                    value={psicologoVinculadoId || formCita.psicologoId}
                    onChange={(e) => {
                      const nuevoPsiId = e.target.value;
                      setFormCita({
                        ...formCita,
                        psicologoId: nuevoPsiId,
                        horarioIndex: primerHorarioDisponibleIndex(nuevoPsiId, formCita.fecha),
                      });
                    }}
                    className={`${input} ${psicologoVinculadoId ? 'bg-axioma-50 cursor-not-allowed opacity-90' : ''}`}
                  >
                    <option value="">Seleccione terapeuta...</option>
                    {psicologos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombres} {p.apellidos} - {p.especialidad} (S/. {p.tarifaPorSesion})
                      </option>
                    ))}
                  </select>

                  {psicologoVinculadoId && (
                    <p className="mt-1.5 text-xs font-medium text-emerald-700">
                      Tu paquete está vinculado a este terapeuta. Para cambiar, contacta a recepción
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 rounded-card-sm border border-axioma-200/80 bg-axioma-50/40 p-4 sm:grid-cols-12">
                  {/* Lado izquierdo: Calendario */}
                  <div className="flex flex-col justify-between rounded-xl border border-axioma-200 bg-white p-3.5 shadow-sm sm:col-span-5">
                    <div>
                      <label htmlFor="fechaCita" className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-axioma-800">
                        <Calendar className="h-3.5 w-3.5 text-axioma-600" />
                        <span>Fecha de cita</span>
                      </label>
                      <input
                        id="fechaCita"
                        type="date"
                        required
                        min={hoyStr}
                        value={formCita.fecha}
                        onChange={(e) => {
                          const nuevaFecha = e.target.value;
                          setFormCita({
                            ...formCita,
                            fecha: nuevaFecha,
                            horarioIndex: primerHorarioDisponibleIndex(psicologoActivoIdModal, nuevaFecha),
                          });
                        }}
                        className={`${input} mt-2 font-medium`}
                      />
                    </div>

                    <div className="mt-3 rounded-lg bg-axioma-50 p-2.5 text-xs text-axiomaText-soft">
                      <p className="font-semibold capitalize text-axiomaText-ink">
                        {formCita.fecha
                          ? new Date(formCita.fecha + 'T00:00:00').toLocaleDateString('es-PE', {
                              weekday: 'long',
                              day: 'numeric',
                              month: 'long',
                            })
                          : 'Seleccione una fecha'}
                      </p>
                      <p className="mt-0.5 text-[11px]">
                        Sesiones de 50 min • Refrigerio 1:00 - 2:00 PM
                      </p>
                    </div>
                  </div>

                  {/* Lado derecho: Grid de Botones de Horarios */}
                  <div className="sm:col-span-7">
                    <label className="block text-xs font-bold uppercase tracking-wider text-axioma-800">
                      Horario de sesión (50 min)
                    </label>
                    {bloquesModalCita.length === 0 ? (
                      <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-xs font-medium text-amber-800">
                        El terapeuta o el centro no tiene horarios de atención disponibles en esta fecha.
                      </div>
                    ) : (
                      <>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          {bloquesModalCita.map((h, i) => {
                            const ocupado = esSlotOcupado(psicologoActivoIdModal, formCita.fecha, h.inicio);
                            const pasado = esHorarioPasado(formCita.fecha, h.inicio);
                            const deshabilitado = ocupado || pasado;
                            const seleccionado = !deshabilitado && formCita.horarioIndex === String(i);
                            return (
                              <button
                                key={i}
                                type="button"
                                disabled={deshabilitado}
                                onClick={() => setFormCita({ ...formCita, horarioIndex: String(i) })}
                                className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.97] ${
                                  deshabilitado
                                    ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                    : seleccionado
                                      ? 'border-axioma-600 bg-axioma-600 text-white shadow-sm ring-2 ring-axioma-600/30'
                                      : 'border-axioma-300 bg-white text-axioma-800 hover:border-axioma-600 hover:bg-axioma-50'
                                }`}
                              >
                                {h.etiqueta}
                              </button>
                            );
                          })}
                        </div>
                        <p className="mt-2 text-[11px] font-medium text-axiomaText-soft">
                          Los horarios en gris no están disponibles.
                        </p>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <span className={label}>3. Modalidad de atención</span>
                  <div className="mt-1.5 grid grid-cols-2 gap-3">
                    <label
                      className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.97] ${
                        formCita.modalidad === 'PRESENCIAL'
                          ? 'border-axioma-600 bg-axioma-50 text-axioma-800 ring-1 ring-axioma-600'
                          : 'border-axioma-200 bg-white text-axioma-600 hover:bg-axioma-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="modalidadCitaPaciente"
                        value="PRESENCIAL"
                        checked={formCita.modalidad === 'PRESENCIAL'}
                        onChange={() => setFormCita({ ...formCita, modalidad: 'PRESENCIAL' })}
                        className="sr-only"
                      />
                      🏢 Presencial
                    </label>
                    <label
                      className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.97] ${
                        formCita.modalidad === 'VIRTUAL'
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-600'
                          : 'border-axioma-200 bg-white text-axioma-600 hover:bg-axioma-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="modalidadCitaPaciente"
                        value="VIRTUAL"
                        checked={formCita.modalidad === 'VIRTUAL'}
                        onChange={() => setFormCita({ ...formCita, modalidad: 'VIRTUAL' })}
                        className="sr-only"
                      />
                      📹 Virtual (Google Meet)
                    </label>
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={procesando}
                    onClick={() => setMostrarModalCita(false)}
                    className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={procesando || bloquesModalCita.length === 0}
                    className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {procesando ? 'Procesando...' : 'Confirmar reserva'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Reprogramar Cita del Paciente (Calendario + Grid de Botones) */}
      {mostrarModalReprogramar && citaSeleccionadaReprog && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-2xl max-h-[92vh] overflow-y-auto`} role="dialog" aria-modal="true" aria-labelledby="titulo-modal-reprog">
              <h3 id="titulo-modal-reprog" className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Reprogramar consulta
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-axiomaText-soft">
                Terapeuta: <strong className="text-axiomaText-ink">{citaSeleccionadaReprog.psicologo?.nombres} {citaSeleccionadaReprog.psicologo?.apellidos}</strong>
              </p>

              <form onSubmit={handleReprogramarCita} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 rounded-card-sm border border-axioma-200/80 bg-axioma-50/40 p-4 sm:grid-cols-12">
                  {/* Lado izquierdo: Fecha */}
                  <div className="flex flex-col justify-between rounded-xl border border-axioma-200 bg-white p-3.5 shadow-sm sm:col-span-5">
                    <div>
                      <label htmlFor="fechaReprogPaciente" className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-axioma-800">
                        <Calendar className="h-3.5 w-3.5 text-axioma-600" />
                        <span>Nueva fecha</span>
                      </label>
                      <input
                        id="fechaReprogPaciente"
                        type="date"
                        required
                        min={hoyStr}
                        value={formReprogramar.fecha}
                        onChange={(e) => {
                          const nuevaFecha = e.target.value;
                          setFormReprogramar({
                            ...formReprogramar,
                            fecha: nuevaFecha,
                            horarioIndex: primerHorarioDisponibleIndex(
                              citaSeleccionadaReprog.psicologoId,
                              nuevaFecha,
                              citaSeleccionadaReprog.id,
                            ),
                          });
                        }}
                        className={`${input} mt-2 font-medium`}
                      />
                    </div>

                    <div className="mt-3 rounded-lg bg-axioma-50 p-2.5 text-xs text-axiomaText-soft">
                      <p className="font-semibold capitalize text-axiomaText-ink">
                        {formReprogramar.fecha
                          ? new Date(formReprogramar.fecha + 'T00:00:00').toLocaleDateString('es-PE', {
                              weekday: 'long',
                              day: 'numeric',
                              month: 'long',
                            })
                          : 'Seleccione una fecha'}
                      </p>
                      <p className="mt-0.5 text-[11px]">
                        Reprogramación sin costo con 24h de anticipación.
                      </p>
                    </div>
                  </div>

                  {/* Lado derecho: Grid de Horarios */}
                  <div className="sm:col-span-7">
                    <label className="block text-xs font-bold uppercase tracking-wider text-axioma-800">
                      Nuevo horario (50 min)
                    </label>
                    {bloquesModalReprog.length === 0 ? (
                      <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-xs font-medium text-amber-800">
                        El terapeuta o el centro no atiende en la fecha seleccionada.
                      </div>
                    ) : (
                      <>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          {bloquesModalReprog.map((h, i) => {
                            const ocupado = esSlotOcupado(
                              citaSeleccionadaReprog.psicologoId,
                              formReprogramar.fecha,
                              h.inicio,
                              citaSeleccionadaReprog.id,
                            );
                            const pasado = esHorarioPasado(formReprogramar.fecha, h.inicio);
                            const deshabilitado = ocupado || pasado;
                            const seleccionado = !deshabilitado && formReprogramar.horarioIndex === String(i);
                            return (
                              <button
                                key={i}
                                type="button"
                                disabled={deshabilitado}
                                onClick={() => setFormReprogramar({ ...formReprogramar, horarioIndex: String(i) })}
                                className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.97] ${
                                  deshabilitado
                                    ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                    : seleccionado
                                      ? 'border-axioma-600 bg-axioma-600 text-white shadow-sm ring-2 ring-axioma-600/30'
                                      : 'border-axioma-300 bg-white text-axioma-800 hover:border-axioma-600 hover:bg-axioma-50'
                                }`}
                              >
                                {h.etiqueta}
                              </button>
                            );
                          })}
                        </div>
                        <p className="mt-2 text-[11px] font-medium text-axiomaText-soft">
                          Los horarios en gris no están disponibles.
                        </p>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="motivoReprogPaciente" className={label}>
                    Motivo de reprogramación (opcional)
                  </label>
                  <input
                    id="motivoReprogPaciente"
                    type="text"
                    placeholder="Ej. Cruce de horario laboral o académico"
                    value={formReprogramar.motivoReprogramacion}
                    onChange={(e) => setFormReprogramar({ ...formReprogramar, motivoReprogramacion: e.target.value })}
                    className={input}
                  />
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={procesando}
                    onClick={() => {
                      setMostrarModalReprogramar(false);
                      setCitaSeleccionadaReprog(null);
                    }}
                    className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={procesando || bloquesModalReprog.length === 0}
                    className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {procesando ? 'Procesando...' : 'Confirmar reprogramación'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Confirmar Cancelación de Cita del Paciente */}
      {citaParaCancelar && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-md`} role="dialog" aria-modal="true" aria-labelledby="titulo-modal-cancelar">
              <h3 id="titulo-modal-cancelar" className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Cancelar cita programada
              </h3>
              <p className="mt-1 text-xs text-axiomaText-soft">
                Fecha: <strong className="text-axiomaText-ink">{fechaCorta(citaParaCancelar.fechaHoraInicio)} ({horaCorta(citaParaCancelar.fechaHoraInicio)})</strong>
              </p>

              {new Date(citaParaCancelar.fechaHoraInicio).getTime() - Date.now() < 24 * 60 * 60 * 1000 &&
              citaParaCancelar.tipoCita === 'TERAPIA' &&
              citaParaCancelar.paquetePacienteId ? (
                <div className="mt-3 rounded-card-sm border border-rose-300 bg-rose-50 p-3 text-xs font-medium leading-relaxed text-rose-900">
                  ⚠️ Atención: Faltan menos de 24 horas para tu sesión. Según el reglamento clínico (RN-22b), la cancelación tardía descuenta 1 sesión de tu paquete activo.
                </div>
              ) : (
                <div className="mt-3 rounded-card-sm border border-axioma-200 bg-axioma-50 p-3 text-xs leading-relaxed text-axiomaText-soft">
                  Estás cancelando con más de 24 horas de anticipación, por lo que no se aplicará ninguna penalización a tu paquete.
                </div>
              )}

              <form onSubmit={handleConfirmarCancelacion} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="motivoCancelacionInput" className={label}>
                    Motivo de cancelación
                  </label>
                  <input
                    id="motivoCancelacionInput"
                    type="text"
                    required
                    placeholder="Indica brevemente el motivo..."
                    value={motivoCancelacion}
                    onChange={(e) => setMotivoCancelacion(e.target.value)}
                    className={input}
                  />
                </div>

                <div className="flex flex-col-reverse gap-2.5 border-t border-axioma-100 pt-4 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={procesando}
                    onClick={() => setCitaParaCancelar(null)}
                    className={`${btnSecondary} ${tamMd} disabled:opacity-50`}
                  >
                    Volver
                  </button>
                  <button
                    type="submit"
                    disabled={procesando}
                    className="inline-flex items-center justify-center rounded-button bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50"
                  >
                    {procesando ? 'Cancelando...' : 'Confirmar cancelación'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
