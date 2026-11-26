'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Users, UserCheck, Video, List, CalendarDays, ChevronLeft, ChevronRight, Calendar, PackageCheck, Plus, LogOut,
  BrainCircuit, RefreshCw, X, Search, CalendarClock, Clock, Printer, CreditCard, Banknote, ShieldCheck
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { apiFetch } from '@/lib/api';
import { LogoAxioma } from '@/components/logo-axioma';
import { ModalConfirmacionAxioma } from '@/components/modal-confirmacion';
import { imprimirFichaSoapA4 } from '@/lib/reporte-soap';
import {
  btnPrimary, btnSecondary, btnIcono, tamMd, focoClaro,
  card, label, input, modalOverlay, modalWrap, modalCard,
  thClase, tdClase, pastilla, claseEstadoCita, claseRiesgo, fechaCorta, horaCorta, fechaYmdLocal, horaHmLocal,
  generarHorariosPorPsicologo,
} from '@/lib/ui';

type Tab = 'agenda' | 'psicologos' | 'pacientes' | 'paquetes' | 'auditoria';

const fondosPaquete = [
  'bg-heather border-white/60',
  'bg-axioma-100 border-axioma-200',
  'bg-white border-axioma-200/70',
];

const ESPECIALIDADES_CLINICAS = [
  'Psicoterapia Cognitivo-Conductual',
  'Terapia Familiar y de Pareja',
  'Terapia Infantil y Adolescente',
  'Terapia Sistémica',
  'Evaluación Psicológica',
  'Psicología Clínica General',
];

// Generar bloques de horario de consulta
const generarHorariosDisponibles = (fechaStr: string) => {
  if (!fechaStr) return [];
  const fecha = new Date(fechaStr + 'T00:00:00');
  const dia = fecha.getDay(); // 0 = Domingo, 6 = Sábado
  if (dia === 0) return []; // Domingos descanso

  const horarios: { inicio: string; fin: string; etiqueta: string }[] = [];
  const horaInicio = 9;
  const horaFin = dia === 6 ? 13 : 18; // Sábados hasta 1pm, Lun-Vie hasta 6pm

  for (let h = horaInicio; h < horaFin; h++) {
    if (dia !== 6 && h === 13) continue; // Refrigerio Lun-Vie 13:00 - 14:00
    const hStr = h.toString().padStart(2, '0');
    const h12 = (h % 12 === 0 ? 12 : h % 12).toString().padStart(2, '0');
    horarios.push({
      inicio: `${hStr}:00`,
      fin: `${hStr}:50`,
      etiqueta: `${h12}:00 - ${h12}:50 ${h < 12 ? 'AM' : 'PM'}`
    });
  }
  return horarios;
};

export default function PanelStaff() {
  const router = useRouter();
  const [usuario, setUsuario] = useState<any>(null);
  const [tabActiva, setTabActiva] = useState<Tab>('agenda');

  // Datos
  const [citas, setCitas] = useState<any[]>([]);
  const [todasLasCitas, setTodasLasCitas] = useState<any[]>([]);
  const [psicologos, setPsicologos] = useState<any[]>([]);
  const [pacientes, setPacientes] = useState<any[]>([]);
  const [catalogoPaquetes, setCatalogoPaquetes] = useState<any[]>([]);
  const [ingresosMes, setIngresosMes] = useState<number>(0);
  const [conteoPagosMes, setConteoPagosMes] = useState<number>(0);
  const [resumenMl, setResumenMl] = useState<any>(null);
  const [logsAuditoria, setLogsAuditoria] = useState<any[]>([]);
  const [cargandoAuditoria, setCargandoAuditoria] = useState(false);
  const [filtrosAuditoria, setFiltrosAuditoria] = useState({
    fechaDesde: '',
    fechaHasta: '',
    accion: '',
    usuarioId: '',
    entidadAfectada: '',
  });
  const [cargando, setCargando] = useState(true);

  // Filtros
  const [filtroFechaCitas, setFiltroFechaCitas] = useState<string>('');
  const [filtroDniPaciente, setFiltroDniPaciente] = useState<string>('');

  // Modales
  const [mostrarModalCita, setMostrarModalCita] = useState(false);
  const [mostrarModalReprogramar, setMostrarModalReprogramar] = useState(false);
  const [citaSeleccionadaParaReprog, setCitaSeleccionadaParaReprog] = useState<any>(null);

  const [mostrarModalEvolucion, setMostrarModalEvolucion] = useState(false);
  const [citaSeleccionadaParaNota, setCitaSeleccionadaParaNota] = useState<any>(null);

  const [mostrarModalPsicologo, setMostrarModalPsicologo] = useState(false);
  const [mostrarModalEditarPsicologo, setMostrarModalEditarPsicologo] = useState(false);
  const [psicologoSeleccionadoParaEditar, setPsicologoSeleccionadoParaEditar] = useState<any>(null);
  const [formEditarPsicologo, setFormEditarPsicologo] = useState({
    nombres: '',
    apellidos: '',
    telefono: '',
    numeroColegiatura: '',
    especialidad: 'Psicoterapia Cognitivo-Conductual',
    tarifaPorSesion: 80,
    biografia: '',
    diasAtencion: ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'],
    horaInicioLV: '09:00',
    horaFinLV: '18:00',
    horaInicioSabado: '09:00',
    horaFinSabado: '13:00',
  });
  const [mostrarModalNuevoPaciente, setMostrarModalNuevoPaciente] = useState(false);
  const [mostrarModalEditarPaciente, setMostrarModalEditarPaciente] = useState(false);
  const [pacienteSeleccionadoParaEditar, setPacienteSeleccionadoParaEditar] = useState<any>(null);

  const [mostrarModalAsignarPaquete, setMostrarModalAsignarPaquete] = useState(false);
  const [pacienteSeleccionadoParaPaquete, setPacienteSeleccionadoParaPaquete] = useState<any>(null);

  const [mostrarModalPago, setMostrarModalPago] = useState(false);
  const [paqueteSeleccionadoParaPago, setPaqueteSeleccionadoParaPago] = useState<any>(null);
  const [pacienteSeleccionadoParaPago, setPacienteSeleccionadoParaPago] = useState<any>(null);
  const [mostrarModalPagoCita, setMostrarModalPagoCita] = useState(false);
  const [citaSeleccionadaParaPago, setCitaSeleccionadaParaPago] = useState<any>(null);
  const [guardandoPago, setGuardandoPago] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [formPago, setFormPago] = useState({
    monto: 0,
    metodoPago: 'Efectivo en recepción',
    notas: '',
  });

  const [mostrarModalCrearPaquete, setMostrarModalCrearPaquete] = useState(false);
  const [modalConfirmacion, setModalConfirmacion] = useState<{
    tipo: 'ASISTENCIA' | 'REVERTIR';
    cita: any;
  } | null>(null);

  const hoyStr = new Date().toISOString().split('T')[0];

  // Vista Agenda: Lista vs Calendario
  const [vistaAgenda, setVistaAgenda] = useState<'lista' | 'calendario'>('lista');
  const [fechaSemanaCalendario, setFechaSemanaCalendario] = useState<Date>(() => {
    const d = new Date();
    const dia = d.getDay();
    const diff = d.getDate() - dia + (dia === 0 ? -6 : 1);
    const lunes = new Date(d.setDate(diff));
    lunes.setHours(0, 0, 0, 0);
    return lunes;
  });
  const diasSemanaCalendario = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(fechaSemanaCalendario);
    d.setDate(d.getDate() + i);
    return d;
  });
  const horasJornada = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'];
  const navegarSemana = (delta: number) => {
    setFechaSemanaCalendario((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + delta);
      return d;
    });
  };
  const irSemanaActual = () => {
    const d = new Date();
    const dia = d.getDay();
    const diff = d.getDate() - dia + (dia === 0 ? -6 : 1);
    const lunes = new Date(d.setDate(diff));
    lunes.setHours(0, 0, 0, 0);
    setFechaSemanaCalendario(lunes);
  };
  const [mostrarModalDetalle, setMostrarModalDetalle] = useState(false);
  const [citaSeleccionadaParaDetalle, setCitaSeleccionadaParaDetalle] = useState<any>(null);
  const [enlaceVideoDetalle, setEnlaceVideoDetalle] = useState('');
  const [guardandoEnlaceVideo, setGuardandoEnlaceVideo] = useState(false);
  const abrirDetalleCita = (cita: any) => {
    setCitaSeleccionadaParaDetalle(cita);
    setEnlaceVideoDetalle(cita.enlaceVideo || '');
    setMostrarModalDetalle(true);
  };

  const handleGuardarEnlaceVideoDetalle = async () => {
    if (!citaSeleccionadaParaDetalle || guardandoEnlaceVideo) return;
    setGuardandoEnlaceVideo(true);
    try {
      const actualizada = await apiFetch(`/citas/${citaSeleccionadaParaDetalle.id}/enlace-video`, {
        method: 'PATCH',
        body: JSON.stringify({
          enlaceVideo: enlaceVideoDetalle.trim() || null,
        }),
      });
      setCitaSeleccionadaParaDetalle((prev: any) =>
        prev ? { ...prev, enlaceVideo: actualizada.enlaceVideo, modalidad: actualizada.modalidad } : prev,
      );
      setCitas((prev) =>
        prev.map((c) =>
          c.id === citaSeleccionadaParaDetalle.id
            ? { ...c, enlaceVideo: actualizada.enlaceVideo, modalidad: actualizada.modalidad }
            : c,
        ),
      );
      setTodasLasCitas((prev) =>
        prev.map((c) =>
          c.id === citaSeleccionadaParaDetalle.id
            ? { ...c, enlaceVideo: actualizada.enlaceVideo, modalidad: actualizada.modalidad }
            : c,
        ),
      );
      toast.success('Enlace de Google Meet actualizado exitosamente.');
    } catch (err: any) {
      toast.error(err.message || 'Error al actualizar enlace de Google Meet');
    } finally {
      setGuardandoEnlaceVideo(false);
    }
  };

  // Formularios
  const [errorModalCita, setErrorModalCita] = useState<string | null>(null);
  const [formCita, setFormCita] = useState({
    pacienteId: '',
    psicologoId: '',
    fecha: hoyStr,
    horarioIndex: '0',
    motivoConsulta: '',
    modalidad: 'PRESENCIAL' as 'PRESENCIAL' | 'VIRTUAL',
    enlaceVideo: '',
  });

  const [formReprogramar, setFormReprogramar] = useState({
    fecha: hoyStr,
    horarioIndex: '0',
    motivoReprogramacion: '',
  });

  const [formNota, setFormNota] = useState({
    motivoConsulta: '',
    subjetivo: '',
    afecto: 'Eutímico / Ansioso',
    lenguaje: 'Fluido y coherente',
    conductaObservada: 'Colaborador, contacto visual adecuado',
    analisis: '',
    cie10: 'F41.1',
    tecnicasUtilizadas: '',
    tareasCasa: '',
    proximaSesion: 'Semanal - Continuar plan terapéutico',
  });

  const [formPsicologo, setFormPsicologo] = useState({
    dni: '',
    nombres: '',
    apellidos: '',
    correo: '',
    contrasena: '',
    telefono: '',
    numeroColegiatura: '',
    especialidad: 'Psicoterapia Cognitivo-Conductual',
    tarifaPorSesion: 80,
    biografia: '',
    diasAtencion: ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'],
    horaInicioLV: '09:00',
    horaFinLV: '18:00',
    horaInicioSabado: '09:00',
    horaFinSabado: '13:00',
  });

  const [formNuevoPaciente, setFormNuevoPaciente] = useState({
    dni: '',
    nombres: '',
    apellidos: '',
    telefono: '',
    correo: '',
    direccion: '',
  });

  const [formEditarPaciente, setFormEditarPaciente] = useState({
    dni: '',
    nombres: '',
    apellidos: '',
    telefono: '',
    direccion: '',
    fechaNacimiento: '',
  });

  const [formAsignarPaquete, setFormAsignarPaquete] = useState({
    paqueteId: '',
    precioPagado: 0,
    metodoPago: 'Yape / Plin',
  });

  const [formCrearPaquete, setFormCrearPaquete] = useState({
    nombre: '',
    descripcion: '',
    cantidadSesiones: 4,
    precio: 280,
    vigenciaDias: 60,
  });

  useEffect(() => {
    const usuarioGuardado = localStorage.getItem('axioma_usuario');
    if (!usuarioGuardado) {
      router.push('/login');
      return;
    }
    const u = JSON.parse(usuarioGuardado);
    if (u.rol !== 'ADMINISTRADOR') {
      if (u.rol === 'PACIENTE') router.push('/paciente');
      else if (u.rol === 'PSICOLOGO') router.push('/psicologo');
      else if (u.rol === 'RECEPCIONISTA') router.push('/recepcion');
      else router.push('/login');
      return;
    }
    setUsuario(u);
    cargarDatos();
  }, []);

  // Cierre accesible de modales con tecla Escape
  useEffect(() => {
    const alPresionarEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || procesando || guardandoPago) return;
      if (mostrarModalDetalle) setMostrarModalDetalle(false);
      else if (mostrarModalCita) setMostrarModalCita(false);
      else if (mostrarModalReprogramar) setMostrarModalReprogramar(false);
      else if (mostrarModalEvolucion) setMostrarModalEvolucion(false);
      else if (mostrarModalPsicologo) setMostrarModalPsicologo(false);
      else if (mostrarModalEditarPsicologo) setMostrarModalEditarPsicologo(false);
      else if (mostrarModalNuevoPaciente) setMostrarModalNuevoPaciente(false);
      else if (mostrarModalEditarPaciente) setMostrarModalEditarPaciente(false);
      else if (mostrarModalAsignarPaquete) setMostrarModalAsignarPaquete(false);
      else if (mostrarModalCrearPaquete) setMostrarModalCrearPaquete(false);
      else if (mostrarModalPago) setMostrarModalPago(false);
      else if (mostrarModalPagoCita) setMostrarModalPagoCita(false);
    };
    document.addEventListener('keydown', alPresionarEscape);
    return () => document.removeEventListener('keydown', alPresionarEscape);
  }, [
    procesando,
    guardandoPago,
    mostrarModalDetalle,
    mostrarModalCita,
    mostrarModalReprogramar,
    mostrarModalEvolucion,
    mostrarModalPsicologo,
    mostrarModalEditarPsicologo,
    mostrarModalNuevoPaciente,
    mostrarModalEditarPaciente,
    mostrarModalAsignarPaquete,
    mostrarModalCrearPaquete,
    mostrarModalPago,
    mostrarModalPagoCita,
  ]);

  const cargarDatos = async (fechaFiltro = filtroFechaCitas) => {
    setCargando(true);
    try {
      const urlCitas = fechaFiltro ? `/citas?fecha=${fechaFiltro}` : '/citas';
      const [dataCitas, dataTodasCitas, dataPsicos, dataPacientes, dataPaquetes, dataMl] = await Promise.all([
        apiFetch(urlCitas),
        apiFetch('/citas'),
        apiFetch('/psicologos'),
        apiFetch('/pacientes'),
        apiFetch('/paquetes/catalogo'),
        apiFetch('/ml/predicciones-resumen').catch(() => null),
      ]);
      setCitas(dataCitas || []);
      setTodasLasCitas(dataTodasCitas || []);
      setPsicologos(dataPsicos || []);
      setPacientes(dataPacientes || []);
      setCatalogoPaquetes(dataPaquetes || []);
      if (dataMl) setResumenMl(dataMl);

      const usuarioLocal = usuario || (typeof window !== 'undefined' && localStorage.getItem('axioma_usuario') ? JSON.parse(localStorage.getItem('axioma_usuario')!) : null);
      if (usuarioLocal?.rol === 'ADMINISTRADOR') {
        try {
          const [dataPagos, dataLogs] = await Promise.all([
            apiFetch('/pagos'),
            apiFetch('/citas/auditoria').catch(() => []),
          ]);
          setIngresosMes(Number(dataPagos?.totalMes || 0));
          setConteoPagosMes(Number(dataPagos?.conteo || 0));
          setLogsAuditoria(Array.isArray(dataLogs) ? dataLogs : []);
        } catch (e) {
          console.warn('Error al cargar pagos o auditoría del mes:', e);
        }
      }
    } catch (err) {
      console.error('Error al cargar datos:', err);
    } finally {
      setCargando(false);
    }
  };

  const cargarLogsAuditoria = async (filtros = filtrosAuditoria) => {
    setCargandoAuditoria(true);
    try {
      const params = new URLSearchParams();
      if (filtros.fechaDesde) params.set('fechaDesde', filtros.fechaDesde);
      if (filtros.fechaHasta) params.set('fechaHasta', filtros.fechaHasta);
      if (filtros.accion) params.set('accion', filtros.accion);
      if (filtros.usuarioId) params.set('usuarioId', filtros.usuarioId);
      if (filtros.entidadAfectada) params.set('entidadAfectada', filtros.entidadAfectada);
      const qs = params.toString();
      const data = await apiFetch(qs ? `/citas/auditoria?${qs}` : '/citas/auditoria');
      setLogsAuditoria(Array.isArray(data) ? data : []);
    } catch (err: any) {
      toast.error(err.message || 'Error al consultar registros de auditoría');
    } finally {
      setCargandoAuditoria(false);
    }
  };

  const abrirAuditoriaParaEntidad = (entidadId: string, entidadAfectada?: string) => {
    const nuevosFiltros = {
      ...filtrosAuditoria,
      entidadAfectada: entidadAfectada || '',
    };
    setFiltrosAuditoria(nuevosFiltros);
    setTabActiva('auditoria');
    cargarLogsAuditoria(nuevosFiltros);
  };

  const cerrarSesion = () => {
    localStorage.removeItem('axioma_token');
    localStorage.removeItem('axioma_usuario');
    router.push('/login');
  };

  // Helper: Comprobar si un slot está ocupado por el psicólogo en esa fecha
  const esSlotOcupado = (psicologoId: string, fecha: string, horaInicioStr: string, excludeCitaId?: string) => {
    if (!psicologoId || !fecha || !horaInicioStr) return false;
    const fuenteCitas = todasLasCitas && todasLasCitas.length > 0 ? todasLasCitas : citas;
    return fuenteCitas.some((c) => {
      if (c.estado === 'CANCELADA' || c.estado === 'REPROGRAMADA') return false;
      if (excludeCitaId && c.id === excludeCitaId) return false;
      if (c.psicologoId !== psicologoId) return false;
      
      const cFechaLocal = fechaYmdLocal(c.fechaHoraInicio);
      const cHoraLocal = horaHmLocal(c.fechaHoraInicio);
      return cFechaLocal === fecha && cHoraLocal === horaInicioStr;
    });
  };

  const obtenerHorariosPsicologo = (fechaStr: string, psicologoId?: string) => {
    const psi = psicologoId ? psicologos.find((p) => p.id === psicologoId) : undefined;
    return generarHorariosPorPsicologo(fechaStr, psi);
  };

  const esHorarioPasado = (fecha: string, horaInicioStr: string) => {
    if (!fecha || !horaInicioStr) return false;
    const slotDate = new Date(`${fecha}T${horaInicioStr}:00`);
    return slotDate < new Date();
  };

  const primerHorarioDisponibleIndex = (psicologoId: string, fecha: string, excludeCitaId?: string) => {
    const bloques = obtenerHorariosPsicologo(fecha, psicologoId);
    const idx = bloques.findIndex(
      (h) => !esHorarioPasado(fecha, h.inicio) && !esSlotOcupado(psicologoId, fecha, h.inicio, excludeCitaId)
    );
    return idx >= 0 ? String(idx) : '0';
  };

  // --- ACCIONES DE CITAS ---
  const handleMarcarAsistencia = (c: any) => {
    if (procesando) return;
    const ahora = new Date();
    const tiempoHastaInicio = new Date(c.fechaHoraInicio).getTime() - ahora.getTime();
    if (tiempoHastaInicio > 30 * 60 * 1000) {
      toast.warning('No se puede marcar asistencia anticipada. La cita está programada para una fecha u hora futura.');
      return;
    }
    setModalConfirmacion({ tipo: 'ASISTENCIA', cita: c });
  };

  const ejecutarConfirmacionModal = async () => {
    if (!modalConfirmacion || procesando) return;
    const { tipo, cita } = modalConfirmacion;
    setProcesando(true);
    try {
      if (tipo === 'ASISTENCIA') {
        await apiFetch(`/citas/${cita.id}/asistencia`, { method: 'PATCH' });
        toast.success('Asistencia registrada y sesión consumida exitosamente.');
      } else if (tipo === 'REVERTIR') {
        await apiFetch(`/citas/${cita.id}/revertir`, { method: 'POST' });
        toast.success('Cita revertida y sesión reintegrada exitosamente.');
      }
      setModalConfirmacion(null);
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al procesar la acción');
    } finally {
      setProcesando(false);
    }
  };

  const handleCrearCita = async (e: React.FormEvent) => {
    e.preventDefault();
    if (procesando) return;
    setErrorModalCita(null);
    const bloques = obtenerHorariosPsicologo(formCita.fecha, formCita.psicologoId);
    const bloque = bloques[parseInt(formCita.horarioIndex)] || bloques[0];
    if (!bloque) {
      toast.warning('La fecha seleccionada no tiene horarios hábiles disponibles (clínica cerrada).');
      return;
    }

    const fechaHoraInicio = `${formCita.fecha}T${bloque.inicio}:00`;
    const fechaHoraFin = `${formCita.fecha}T${bloque.fin}:00`;

    if (new Date(fechaHoraInicio) < new Date()) {
      toast.warning('No se puede agendar una cita en una fecha u hora que ya ha pasado.');
      return;
    }

    if (esSlotOcupado(formCita.psicologoId, formCita.fecha, bloque.inicio)) {
      toast.warning('El horario seleccionado ya se encuentra ocupado por otra cita con el terapeuta.');
      return;
    }

    setProcesando(true);
    try {
      await apiFetch('/citas', {
        method: 'POST',
        body: JSON.stringify({
          pacienteId: formCita.pacienteId,
          psicologoId: formCita.psicologoId,
          fechaHoraInicio,
          fechaHoraFin,
          motivoConsulta: formCita.motivoConsulta || 'Consulta terapéutica',
          modalidad: formCita.modalidad,
          ...(formCita.modalidad === 'VIRTUAL' && formCita.enlaceVideo.trim()
            ? { enlaceVideo: formCita.enlaceVideo.trim() }
            : {}),
        }),
      });
      toast.success('Cita agendada exitosamente.');
      setMostrarModalCita(false);
      setErrorModalCita(null);
      setFormCita({
        pacienteId: '',
        psicologoId: '',
        fecha: hoyStr,
        horarioIndex: '0',
        motivoConsulta: '',
        modalidad: 'PRESENCIAL',
        enlaceVideo: '',
      });
      cargarDatos();
    } catch (err: any) {
      const msg = err.message || 'Error al agendar cita';
      setErrorModalCita(msg);
      toast.error(msg);
    } finally {
      setProcesando(false);
    }
  };

  const pacienteSeleccionadoCita = pacientes.find((p) => p.id === formCita.pacienteId);
  const paqueteActivoCita = pacienteSeleccionadoCita?.paquetesPaciente?.find(
    (pk: any) => pk.estado === 'ACTIVO' && pk.sesionesRestantes > 0
  );
  const paquetePendienteCita = !paqueteActivoCita
    ? pacienteSeleccionadoCita?.paquetesPaciente?.find((pk: any) => pk.estado === 'PENDIENTE_PAGO')
    : null;
  const psicologoVinculadoId = paqueteActivoCita?.psicologoId || '';
  const psicologoVinculadoObj = psicologoVinculadoId
    ? paqueteActivoCita?.psicologo || psicologos.find((ps) => ps.id === psicologoVinculadoId)
    : null;
  const nombrePsicologoVinculado = psicologoVinculadoObj
    ? `${psicologoVinculadoObj.nombres} ${psicologoVinculadoObj.apellidos || ''}`.trim()
    : 'asignado';

  const abrirModalReprogramar = (cita: any) => {
    setCitaSeleccionadaParaReprog(cita);
    const fechaActual = cita.fechaHoraInicio.split('T')[0];
    const fechaInicial = fechaActual >= hoyStr ? fechaActual : hoyStr;
    setFormReprogramar({
      fecha: fechaInicial,
      horarioIndex: primerHorarioDisponibleIndex(cita.psicologoId, fechaInicial, cita.id),
      motivoReprogramacion: '',
    });
    setMostrarModalReprogramar(true);
  };

  const handleReprogramarCita = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!citaSeleccionadaParaReprog || procesando) return;
    const bloques = obtenerHorariosPsicologo(formReprogramar.fecha, citaSeleccionadaParaReprog.psicologoId);
    const bloque = bloques[parseInt(formReprogramar.horarioIndex)] || bloques[0];
    if (!bloque) {
      toast.warning('La fecha seleccionada no tiene horarios disponibles en la clínica.');
      return;
    }

    const nuevaFechaHoraInicio = `${formReprogramar.fecha}T${bloque.inicio}:00`;
    const nuevaFechaHoraFin = `${formReprogramar.fecha}T${bloque.fin}:00`;

    if (new Date(nuevaFechaHoraInicio) < new Date()) {
      toast.warning('No se puede reprogramar la cita a una fecha u hora pasada.');
      return;
    }

    if (esSlotOcupado(citaSeleccionadaParaReprog.psicologoId, formReprogramar.fecha, bloque.inicio, citaSeleccionadaParaReprog.id)) {
      toast.warning('El horario seleccionado ya está reservado por otra cita.');
      return;
    }

    setProcesando(true);
    try {
      await apiFetch(`/citas/${citaSeleccionadaParaReprog.id}/reprogramar`, {
        method: 'PUT',
        body: JSON.stringify({
          nuevaFechaHoraInicio,
          nuevaFechaHoraFin,
          motivoReprogramacion: formReprogramar.motivoReprogramacion || 'Reprogramación solicitada',
        }),
      });
      toast.success('Cita reprogramada exitosamente.');
      setMostrarModalReprogramar(false);
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al reprogramar la cita');
    } finally {
      setProcesando(false);
    }
  };

  // --- NOTA CLÍNICA SOAP (AUDITORÍA & PERSISTENCIA UTF-8) ---
  const parsearObservaciones = (obs: string) => {
    let afecto = 'Eutímico / Ansioso';
    let lenguaje = 'Fluido y coherente';
    let conducta = 'Colaborador, contacto visual adecuado';

    if (obs) {
      const matchAfecto = obs.match(/Afecto:\s*([^|]+)/i);
      const matchLenguaje = obs.match(/Lenguaje:\s*([^|]+)/i);
      const matchConducta = obs.match(/Conducta:\s*(.+)/i);

      if (matchAfecto) afecto = matchAfecto[1].trim();
      if (matchLenguaje) lenguaje = matchLenguaje[1].trim();
      if (matchConducta) conducta = matchConducta[1].trim();
      else if (!matchAfecto && !matchLenguaje) conducta = obs.trim();
    }
    return { afecto, lenguaje, conducta };
  };

  const parsearNotaEvolucion = (nota: string) => {
    let subjetivo = '';
    let analisis = '';
    let cie10 = 'F41.1 (Ansiedad generalizada)';
    let proximaSesion = 'Semanal - Continuar plan terapéutico';

    if (nota) {
      const matchS = nota.match(/(?:^|\n)\s*S:\s*([\s\S]*?)(?=(?:\n\s*A:|\n\s*CIE-10:|\n\s*Plan:|$))/i);
      const matchA = nota.match(/(?:^|\n)\s*A:\s*([\s\S]*?)(?=(?:\n\s*CIE-10:|\n\s*Plan:|$))/i);
      const matchCie = nota.match(/(?:^|\n)\s*CIE-10:\s*([^\n]+)/i);
      const matchPlan = nota.match(/(?:^|\n)\s*(?:Plan|Próxima Sesión):\s*([\s\S]*?)$/i);

      if (matchS) subjetivo = matchS[1].trim();
      else subjetivo = nota.trim();

      if (matchA) analisis = matchA[1].trim();
      if (matchCie) cie10 = matchCie[1].trim();
      if (matchPlan) proximaSesion = matchPlan[1].trim();
    }
    return { subjetivo, analisis, cie10, proximaSesion };
  };

  const abrirModalNota = async (cita: any) => {
    setCitaSeleccionadaParaNota(cita);
    setFormNota({
      motivoConsulta: cita.motivoConsulta || 'Consulta psicoterapéutica',
      subjetivo: '',
      afecto: 'Eutímico / Ansioso',
      lenguaje: 'Fluido y coherente',
      conductaObservada: 'Colaborador, contacto visual adecuado',
      analisis: '',
      cie10: 'F41.1',
      tecnicasUtilizadas: 'Técnicas cognitivo-conductuales, reestructuración y respiración',
      tareasCasa: '',
      proximaSesion: 'Semanal - Continuar plan terapéutico',
    });

    try {
      const evolucion = await apiFetch(`/citas/${cita.id}/evolucion`);
      if (evolucion) {
        const { afecto, lenguaje, conducta } = parsearObservaciones(evolucion.observacionesConductuales || '');
        const { subjetivo, analisis, cie10, proximaSesion } = parsearNotaEvolucion(evolucion.notaEvolucion || '');

        setFormNota({
          motivoConsulta: evolucion.motivoConsulta || cita.motivoConsulta || 'Consulta psicoterapéutica',
          subjetivo: subjetivo || evolucion.notaEvolucion || '',
          afecto,
          lenguaje,
          conductaObservada: conducta,
          analisis: analisis || '',
          cie10: cie10 || 'F41.1',
          tecnicasUtilizadas: evolucion.tecnicasUtilizadas || '',
          tareasCasa: evolucion.tareasCasa || '',
          proximaSesion: proximaSesion || 'Semanal - Continuar plan terapéutico',
        });
      }
    } catch (err: any) {
      console.log('No se pudo cargar la nota previa:', err);
    }
    setMostrarModalEvolucion(true);
  };

  // --- ACCIÓN EXCLUSIVA ADMINISTRADOR: REVERTIR CITA ---
  const handleRevertirCita = (cita: any) => {
    if (procesando) return;
    if (usuario?.rol !== 'ADMINISTRADOR') {
      toast.error('Acción restringida exclusivamente para Administradores.');
      return;
    }
    setModalConfirmacion({ tipo: 'REVERTIR', cita });
  };

  // Impresión formal de reporte clínico SOAP
  const handleImprimirReporte = () => {
    if (!citaSeleccionadaParaNota) return;
    imprimirFichaSoapA4({
      cita: citaSeleccionadaParaNota,
      formNota,
      modoAuditoria: true,
      onErrorVentana: () => toast.error('Por favor permite ventanas emergentes para imprimir la nota clínica.'),
    });
  };

  // --- REGISTRO DE PSICÓLOGO (HU-02) ---
  const handleCrearPsicologo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (procesando) return;
    if (!/^[0-9]{8}$/.test(formPsicologo.dni)) {
      toast.error('El DNI debe tener 8 dígitos numéricos');
      return;
    }
    if (!/^[0-9]{9}$/.test(formPsicologo.telefono)) {
      toast.error('El teléfono debe tener 9 dígitos');
      return;
    }
    setProcesando(true);
    try {
      await apiFetch('/psicologos', {
        method: 'POST',
        body: JSON.stringify({
          ...formPsicologo,
          tarifaPorSesion: Number(formPsicologo.tarifaPorSesion),
        }),
      });
      toast.success('Psicólogo registrado exitosamente con su horario de disponibilidad.');
      setMostrarModalPsicologo(false);
      setFormPsicologo({
        dni: '',
        nombres: '',
        apellidos: '',
        correo: '',
        contrasena: '',
        telefono: '',
        numeroColegiatura: '',
        especialidad: 'Psicoterapia Cognitivo-Conductual',
        tarifaPorSesion: 80,
        biografia: '',
        diasAtencion: ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'],
        horaInicioLV: '09:00',
        horaFinLV: '18:00',
        horaInicioSabado: '09:00',
        horaFinSabado: '13:00',
      });
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al registrar psicólogo');
    } finally {
      setProcesando(false);
    }
  };

  // --- EDITAR PERFIL Y HORARIO DE PSICÓLOGO (HU-07) ---
  const abrirModalEditarPsicologo = (psi: any) => {
    setPsicologoSeleccionadoParaEditar(psi);
    const disps: any[] = psi.disponibilidades || [];
    const dispLv = disps.find((d) => d.diaSemana !== 'SABADO' && d.estaActivo !== false);
    const dispSab = disps.find((d) => d.diaSemana === 'SABADO' && d.estaActivo !== false);
    const diasActivos =
      disps.length > 0
        ? Array.from(new Set(disps.filter((d) => d.estaActivo !== false).map((d) => String(d.diaSemana))))
        : ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];

    setFormEditarPsicologo({
      nombres: psi.nombres || '',
      apellidos: psi.apellidos || '',
      telefono: psi.telefono || '',
      numeroColegiatura: psi.numeroColegiatura || '',
      especialidad: psi.especialidad || 'Psicoterapia Cognitivo-Conductual',
      tarifaPorSesion: Number(psi.tarifaPorSesion || 80),
      biografia: psi.biografia || '',
      diasAtencion: diasActivos,
      horaInicioLV: dispLv?.horaInicio || '09:00',
      horaFinLV: dispLv?.horaFin || '18:00',
      horaInicioSabado: dispSab?.horaInicio || '09:00',
      horaFinSabado: dispSab?.horaFin || '13:00',
    });
    setMostrarModalEditarPsicologo(true);
  };

  const toggleDiaEditarPsicologo = (dia: string) => {
    setFormEditarPsicologo((prev) => {
      const existe = prev.diasAtencion.includes(dia);
      const nuevos = existe
        ? prev.diasAtencion.filter((d) => d !== dia)
        : [...prev.diasAtencion, dia];
      return { ...prev, diasAtencion: nuevos };
    });
  };

  const handleActualizarPsicologo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!psicologoSeleccionadoParaEditar || procesando) return;
    if (formEditarPsicologo.diasAtencion.length === 0) {
      toast.error('Debes seleccionar al menos un día hábil de atención.');
      return;
    }
    setProcesando(true);
    try {
      await apiFetch(`/psicologos/${psicologoSeleccionadoParaEditar.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...formEditarPsicologo,
          tarifaPorSesion: Number(formEditarPsicologo.tarifaPorSesion),
        }),
      });
      toast.success('Perfil y horarios del psicólogo actualizados exitosamente.');
      setMostrarModalEditarPsicologo(false);
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al actualizar el horario del psicólogo');
    } finally {
      setProcesando(false);
    }
  };

  // --- REGISTRAR NUEVO PACIENTE ---
  const handleCrearPaciente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (procesando) return;
    if (!/^[0-9]{8}$/.test(formNuevoPaciente.dni)) {
      toast.error('El DNI debe tener 8 dígitos numéricos');
      return;
    }
    if (!/^[0-9]{9}$/.test(formNuevoPaciente.telefono)) {
      toast.error('El teléfono debe tener 9 dígitos');
      return;
    }
    setProcesando(true);
    try {
      await apiFetch('/pacientes', {
        method: 'POST',
        body: JSON.stringify(formNuevoPaciente),
      });
      toast.success('Paciente registrado exitosamente.');
      setMostrarModalNuevoPaciente(false);
      setFormNuevoPaciente({
        dni: '',
        nombres: '',
        apellidos: '',
        telefono: '',
        correo: '',
        direccion: '',
      });
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al registrar paciente');
    } finally {
      setProcesando(false);
    }
  };

  // --- MODIFICAR DATOS DEL PACIENTE (HU-06) ---
  const abrirModalEditarPaciente = (paciente: any) => {
    setPacienteSeleccionadoParaEditar(paciente);
    setFormEditarPaciente({
      dni: paciente.dni || '',
      nombres: paciente.nombres || '',
      apellidos: paciente.apellidos || '',
      telefono: paciente.telefono || '',
      direccion: paciente.direccion || '',
      fechaNacimiento: paciente.fechaNacimiento ? paciente.fechaNacimiento.split('T')[0] : '',
    });
    setMostrarModalEditarPaciente(true);
  };

  const handleActualizarPaciente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pacienteSeleccionadoParaEditar || procesando) return;
    setProcesando(true);
    try {
      await apiFetch(`/pacientes/${pacienteSeleccionadoParaEditar.id}`, {
        method: 'PUT',
        body: JSON.stringify(formEditarPaciente),
      });
      toast.success('Datos del paciente actualizados correctamente.');
      setMostrarModalEditarPaciente(false);
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al actualizar paciente');
    } finally {
      setProcesando(false);
    }
  };

  // --- ASIGNAR PAQUETE A PACIENTE (HU-09) ---
  const abrirModalAsignarPaquete = (paciente: any) => {
    setPacienteSeleccionadoParaPaquete(paciente);
    const primerPkg = catalogoPaquetes[0];
    setFormAsignarPaquete({
      paqueteId: primerPkg ? primerPkg.id : '',
      precioPagado: primerPkg ? Number(primerPkg.precio) : 280,
      metodoPago: 'Yape / Plin',
    });
    setMostrarModalAsignarPaquete(true);
  };

  const handleAsignarPaquete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pacienteSeleccionadoParaPaquete || procesando) return;
    setProcesando(true);
    try {
      await apiFetch('/paquetes/asignar', {
        method: 'POST',
        body: JSON.stringify({
          pacienteId: pacienteSeleccionadoParaPaquete.id,
          paqueteId: formAsignarPaquete.paqueteId,
          precioPagado: Number(formAsignarPaquete.precioPagado),
          metodoPago: formAsignarPaquete.metodoPago,
        }),
      });
      toast.success('Paquete asignado en estado PENDIENTE DE PAGO. Registra el pago para activarlo.');
      setMostrarModalAsignarPaquete(false);
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al asignar paquete');
    } finally {
      setProcesando(false);
    }
  };

  // --- REGISTRAR PAGO DE PAQUETE (ACTIVACIÓN) ---
  const abrirModalRegistrarPago = (paquete: any, paciente: any) => {
    setPaqueteSeleccionadoParaPago(paquete);
    setPacienteSeleccionadoParaPago(paciente);
    setFormPago({
      monto: Number(paquete.paquete?.precio || 0),
      metodoPago: 'Efectivo en recepción',
      notas: '',
    });
    setMostrarModalPago(true);
  };

  const handleRegistrarPago = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paqueteSeleccionadoParaPago) return;
    setGuardandoPago(true);
    try {
      await apiFetch(`/paquetes/${paqueteSeleccionadoParaPago.id}/registrar-pago`, {
        method: 'PATCH',
        body: JSON.stringify({
          monto: Number(formPago.monto),
          metodoPago: formPago.metodoPago,
          notas: formPago.notas,
        }),
      });
      toast.success('Pago registrado exitosamente. El paquete ahora está ACTIVO.');
      setMostrarModalPago(false);
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al registrar pago');
    } finally {
      setGuardandoPago(false);
    }
  };

  // --- REGISTRAR PAGO DE CITA INDIVIDUAL O EVALUACIÓN (HU-29, RN-01, RN-30) ---
  const abrirModalRegistrarPagoCita = (cita: any) => {
    setCitaSeleccionadaParaPago(cita);
    const montoOficial = cita.tipoCita === 'EVALUACION' ? 80 : 70;
    setFormPago({
      monto: montoOficial,
      metodoPago: 'Efectivo en recepción',
      notas: '',
    });
    setMostrarModalPagoCita(true);
  };

  const handleRegistrarPagoCita = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!citaSeleccionadaParaPago || guardandoPago) return;
    setGuardandoPago(true);
    try {
      await apiFetch(`/pagos/cita/${citaSeleccionadaParaPago.id}`, {
        method: 'POST',
        body: JSON.stringify({
          metodoPago: formPago.metodoPago,
          notas: formPago.notas,
        }),
      });
      toast.success('Pago de sesión individual registrado exitosamente.');
      setMostrarModalPagoCita(false);
      setCitaSeleccionadaParaPago(null);
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al registrar el pago de la cita');
    } finally {
      setGuardandoPago(false);
    }
  };

  // --- CREAR NUEVO PAQUETE (HU-08) ---
  const sesionesPaqueteInvalido = Number(formCrearPaquete.cantidadSesiones) < 1;
  const precioPaqueteInvalido = Number(formCrearPaquete.precio) <= 0;
  const vigenciaPaqueteInvalida = Number(formCrearPaquete.vigenciaDias) < 1;

  const handleCrearPaquete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (procesando) return;
    if (sesionesPaqueteInvalido) {
      toast.error('El número de sesiones debe ser mayor a 0 (mínimo 1).');
      return;
    }
    if (precioPaqueteInvalido) {
      toast.error('El precio del paquete debe ser mayor a S/ 0.');
      return;
    }
    if (vigenciaPaqueteInvalida) {
      toast.error('La vigencia debe ser mayor a 0 (mínimo 1 día).');
      return;
    }
    setProcesando(true);
    try {
      await apiFetch('/paquetes', {
        method: 'POST',
        body: JSON.stringify({
          ...formCrearPaquete,
          cantidadSesiones: Number(formCrearPaquete.cantidadSesiones),
          precio: Number(formCrearPaquete.precio),
          vigenciaDias: Number(formCrearPaquete.vigenciaDias),
        }),
      });
      toast.success('Nuevo paquete registrado en el catálogo.');
      setMostrarModalCrearPaquete(false);
      setFormCrearPaquete({
        nombre: '',
        descripcion: '',
        cantidadSesiones: 4,
        precio: 280,
        vigenciaDias: 60,
      });
      cargarDatos();
    } catch (err: any) {
      toast.error(err.message || 'Error al crear paquete');
    } finally {
      setProcesando(false);
    }
  };

  const esAdmin = usuario?.rol === 'ADMINISTRADOR';

  // Filtros en memoria
  const pacientesFiltrados = pacientes.filter((p) => {
    if (!filtroDniPaciente.trim()) return true;
    return (
      p.dni.toLowerCase().includes(filtroDniPaciente.toLowerCase()) ||
      p.nombres.toLowerCase().includes(filtroDniPaciente.toLowerCase()) ||
      p.apellidos.toLowerCase().includes(filtroDniPaciente.toLowerCase())
    );
  });

  const citasFiltradas = citas;

  const citasAtendidas = citasFiltradas.filter((c) => c.estado === 'ATENDIDA').length;

  const pestanas: { id: Tab; Icono: typeof Calendar; texto: string; soloAdmin: boolean }[] = [
    { id: 'agenda', Icono: Calendar, texto: 'Agenda Central & ML', soloAdmin: false },
    { id: 'psicologos', Icono: UserCheck, texto: 'Cuerpo Psicológico', soloAdmin: true },
    { id: 'pacientes', Icono: Users, texto: 'Directorio de Pacientes', soloAdmin: true },
    { id: 'paquetes', Icono: PackageCheck, texto: 'Paquetes Terapéuticos', soloAdmin: true },
    { id: 'auditoria', Icono: ShieldCheck, texto: 'Auditoría Clínica', soloAdmin: true },
  ];

  const metricas = [
    { etiqueta: 'Citas registradas', valor: citasFiltradas.length, nota: `${citasAtendidas} atendidas`, fondo: 'bg-axioma-100 border-axioma-200', notaClase: 'text-axioma-700' },
    ...(esAdmin
      ? [
          {
            etiqueta: 'Ingresos del Mes',
            prefijo: 'S/.',
            valor: ingresosMes.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
            esMoneda: true,
            nota: `${conteoPagosMes} cobro(s)`,
            fondo: 'bg-emerald-50 border-emerald-200',
            notaClase: 'text-emerald-700/80 font-medium',
            Icono: Banknote,
            iconoClase: 'text-emerald-600',
          },
        ]
      : []),
    { etiqueta: 'Pacientes en el centro', valor: pacientes.length, nota: 'Tratamiento activo', fondo: 'bg-white border-axioma-200/70', notaClase: 'text-axiomaText-soft' },
    { etiqueta: 'Psicólogos activos', valor: psicologos.length, nota: 'Colegiados C.Ps.P.', fondo: 'bg-axioma-100 border-axioma-200', notaClase: 'text-axioma-700' },
  ];

  const citasActivasMl = (todasLasCitas.length > 0 ? todasLasCitas : citas).filter((c) => c.estado !== 'CANCELADA');
  const conteoBajo = resumenMl?.distribucionRiesgo?.bajo ?? citasActivasMl.filter((c) => !c.nivelRiesgoInasistencia || c.nivelRiesgoInasistencia === 'BAJO').length;
  const conteoMedio = resumenMl?.distribucionRiesgo?.medio ?? citasActivasMl.filter((c) => c.nivelRiesgoInasistencia === 'MEDIO').length;
  const conteoAlto = resumenMl?.distribucionRiesgo?.alto ?? citasActivasMl.filter((c) => c.nivelRiesgoInasistencia === 'ALTO').length;
  const totalCitasMl = Math.max(1, (resumenMl?.totalCitas ?? citasActivasMl.length) || (conteoBajo + conteoMedio + conteoAlto));
  const pctBajo = Math.round((conteoBajo / totalCitasMl) * 100);
  const pctMedio = Math.round((conteoMedio / totalCitasMl) * 100);
  const pctAlto = Math.round((conteoAlto / totalCitasMl) * 100);
  const precisionPct =
    resumenMl?.precision !== undefined
      ? Math.round(Number(resumenMl.precision) * 1000) / 10
      : 0;
  const rocAucValor = resumenMl?.rocAuc ?? '—';
  const origenDatosMl = resumenMl?.origenDatos || 'CORPUS_ACADEMICO_SIMULADO';
  const particionesMl = resumenMl?.particiones;
  const datosDonutPrecision = [
    { name: 'Precisión del modelo', value: precisionPct, color: '#0d9488' },
    { name: 'Margen residual', value: Math.round((100 - precisionPct) * 10) / 10, color: '#e2e8f0' },
  ];

  const tituloVista = tabActiva === 'agenda' ? 'Agenda Central & Predicción ML'
      : tabActiva === 'psicologos' ? 'Personal Médico Colegiado'
        : tabActiva === 'pacientes' ? 'Directorio de Pacientes'
          : tabActiva === 'auditoria' ? 'Auditoría de Operaciones & Accesos Clínicos'
            : 'Catálogo de Paquetes Terapéuticos';

  return (
    <div className="flex min-h-screen flex-col bg-axioma-50 font-sans text-axiomaText-ink antialiased selection:bg-axioma-200 lg:flex-row">

      {/* SIDEBAR */}
      <aside className="flex shrink-0 flex-col gap-4 bg-axioma-900 p-4 text-white lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:justify-between lg:gap-0 lg:p-6">
        <div>
          <div className="flex items-center justify-between">
            <LogoAxioma oscuro subtitulo="Panel de Dirección" />
            <button
              onClick={cerrarSesion}
              title="Cerrar Sesión"
              aria-label="Cerrar sesión"
              className={`rounded-full p-2.5 text-axioma-200 transition hover:bg-white/10 hover:text-white lg:hidden ${focoClaro}`}
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>

          <nav
            className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:mt-8 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:px-0 lg:pb-0"
            aria-label="Secciones del panel"
          >
            {pestanas
              .filter((p) => !p.soloAdmin || esAdmin)
              .map(({ id, Icono, texto }) => (
                <button
                  key={id}
                  onClick={() => setTabActiva(id)}
                  aria-current={tabActiva === id ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-button px-4 py-2.5 text-sm font-medium transition-colors duration-150 lg:w-full ${focoClaro} ${tabActiva === id
                    ? 'bg-axioma-600 text-white'
                    : 'text-axioma-100 hover:bg-white/10 hover:text-white'
                    }`}
                >
                  <Icono className="h-4 w-4" />
                  <span>{texto}</span>
                </button>
              ))}
          </nav>
        </div>

        {/* Perfil del usuario (desktop) */}
        <div className="hidden rounded-card-sm bg-white/10 p-3.5 lg:block">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {usuario?.perfil?.nombres ? `${usuario.perfil.nombres} ${usuario.perfil.apellidos}` : usuario?.correo}
              </p>
              <p className="text-xs font-medium text-axioma-200">
                Administrador del Centro
              </p>
            </div>
            <button
              onClick={cerrarSesion}
              title="Cerrar Sesión"
              aria-label="Cerrar sesión"
              className={`shrink-0 rounded-full p-2 text-axioma-200 transition hover:bg-white/10 hover:text-white ${focoClaro}`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* CONTENIDO PRINCIPAL */}
      <main className="min-w-0 flex-1 animate-fade-in p-4 motion-reduce:animate-none sm:p-6 lg:p-10">
        <div className="mx-auto max-w-[1400px]">

          {/* Cabecera de la vista */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink sm:text-3xl">
                {tituloVista}
              </h1>
              <p className="mt-1 text-sm text-axiomaText-soft">
                Supervisión en vivo de sesiones, psicólogos, pacientes y paquetes terapéuticos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => cargarDatos()} title="Actualizar datos" aria-label="Actualizar datos" className={btnIcono}>
                <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin motion-reduce:animate-none' : ''}`} />
              </button>

              {/* Botón Agendar Cita */}
              {tabActiva === 'agenda' && (
                <button onClick={() => setMostrarModalCita(true)} className={`${btnPrimary} ${tamMd}`}>
                  <Plus className="h-4 w-4" />
                  <span>Agendar cita</span>
                </button>
              )}

              {/* Botón Nuevo Psicólogo */}
              {esAdmin && tabActiva === 'psicologos' && (
                <button onClick={() => setMostrarModalPsicologo(true)} className={`${btnPrimary} ${tamMd}`}>
                  <Plus className="h-4 w-4" />
                  <span>Registrar psicólogo</span>
                </button>
              )}

              {/* Botón Nuevo Paciente */}
              {esAdmin && tabActiva === 'pacientes' && (
                <button onClick={() => setMostrarModalNuevoPaciente(true)} className={`${btnPrimary} ${tamMd}`}>
                  <Plus className="h-4 w-4" />
                  <span>Nuevo paciente</span>
                </button>
              )}

              {/* Botón Crear Paquete */}
              {esAdmin && tabActiva === 'paquetes' && (
                <button onClick={() => setMostrarModalCrearPaquete(true)} className={`${btnPrimary} ${tamMd}`}>
                  <Plus className="h-4 w-4" />
                  <span>Crear paquete</span>
                </button>
              )}
            </div>
          </div>

          {/* Métricas */}
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {metricas.map((m: any) => (
              <div
                key={m.etiqueta}
                className={`flex h-full flex-col justify-between overflow-hidden rounded-card border p-5 shadow-card ${m.fondo}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium text-axiomaText-soft">{m.etiqueta}</span>
                  {m.Icono && <m.Icono className={`h-4 w-4 shrink-0 ${m.iconoClase || 'text-axiomaText-soft'}`} />}
                </div>

                {m.esMoneda ? (
                  <div className="mt-2 min-w-0">
                    <div
                      className="flex min-w-0 items-baseline gap-1.5"
                      title={`${m.prefijo} ${m.valor}`}
                    >
                      <span className="shrink-0 text-sm font-semibold text-axiomaText-soft">
                        {m.prefijo}
                      </span>
                      <span className="truncate font-display text-[clamp(1.5rem,2.2vw,1.875rem)] font-bold leading-tight tracking-heading tabular-nums text-axiomaText-ink">
                        {m.valor}
                      </span>
                    </div>
                    <p className={`mt-1 truncate text-xs ${m.notaClase}`}>
                      {m.nota}
                    </p>
                  </div>
                ) : (
                  <div className="mt-2 min-w-0">
                    <div className="truncate font-display text-3xl font-bold leading-tight tracking-heading tabular-nums text-axiomaText-ink">
                      {m.valor}
                    </div>
                    <p className={`mt-1 truncate text-xs font-semibold ${m.notaClase}`}>
                      {m.nota}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Tarjeta Dashboard Machine Learning (Donut Chart + Predicciones de Riesgo) */}
          <div className="mt-6 rounded-card border border-axioma-200 bg-white p-6 shadow-card">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              {/* Columna Izquierda: Donut Chart de Precisión + ROC-AUC */}
              <div className="flex flex-col items-center gap-5 sm:flex-row lg:w-5/12">
                <div className="relative h-40 w-40 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={datosDonutPrecision}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={72}
                        startAngle={90}
                        endAngle={-270}
                        strokeWidth={0}
                      >
                        {datosDonutPrecision.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: any) => `${value}%`} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-display text-2xl font-bold text-axioma-900">{precisionPct}%</span>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-axiomaText-soft">Precisión</span>
                  </div>
                </div>

                <div className="space-y-2 text-center sm:text-left">
                  <div className="inline-flex items-center gap-2 rounded-tag bg-axioma-900 px-3 py-1 text-xs font-bold text-white">
                    <BrainCircuit className="h-3.5 w-3.5 text-axioma-300" />
                    <span>Modelo Machine Learning</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                    <span className="rounded-tag border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-900">
                      Exactitud: {precisionPct}%
                    </span>
                    <span className="rounded-tag border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-900">
                      ROC-AUC: {rocAucValor}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-axiomaText-soft">
                    El modelo analiza 6 variables (Regresión Logística L2) para predecir la inasistencia (No-Show).
                  </p>
                  <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                    Origen: {origenDatosMl === 'CORPUS_ACADEMICO_SIMULADO' ? 'Corpus Académico Simulado (70/15/15)' : origenDatosMl}
                    {particionesMl ? ` • Train=${particionesMl.entrenamiento} / Val=${particionesMl.validacion} / Test=${particionesMl.prueba}` : ''}
                  </p>
                </div>
              </div>

              {/* Columna Derecha / Inferior: Tabla-lista de predicciones de riesgo */}
              <div className="flex-1 rounded-card-sm border border-axioma-100 bg-axioma-50/50 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-axioma-900">
                    Predicciones de riesgo de las citas ({resumenMl?.totalCitas ?? citasActivasMl.length} registradas)
                  </span>
                  <span className="text-[11px] font-medium text-axiomaText-soft">Regresión Logística</span>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-white px-3.5 py-2">
                    <span className="flex items-center gap-2 font-semibold text-emerald-900">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                      Riesgo Bajo: {conteoBajo} citas ({pctBajo}%)
                    </span>
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-emerald-100">
                      <div className="h-full bg-emerald-500" style={{ width: `${pctBajo}%` }} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-white px-3.5 py-2">
                    <span className="flex items-center gap-2 font-semibold text-amber-900">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                      Riesgo Medio: {conteoMedio} citas ({pctMedio}%)
                    </span>
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-amber-100">
                      <div className="h-full bg-amber-500" style={{ width: `${pctMedio}%` }} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-white px-3.5 py-2">
                    <span className="flex items-center gap-2 font-semibold text-rose-900">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                      Riesgo Alto: {conteoAlto} citas ({pctAlto}%)
                    </span>
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-rose-100">
                      <div className="h-full bg-rose-500" style={{ width: `${pctAlto}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ----------------- TAB: AGENDA CENTRAL & CITAS ----------------- */}
          {tabActiva === 'agenda' && (
            <div className="mt-6 space-y-4">
              {/* Barra de Filtro de Fecha */}
              <div className={`${card} flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between`}>
                <div className="flex items-center gap-3">
                  <CalendarClock className="h-5 w-5 text-axioma-700" />
                  <span className="text-sm font-semibold text-axiomaText-ink">Filtrar citas por día:</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={filtroFechaCitas}
                    onChange={(e) => {
                      setFiltroFechaCitas(e.target.value);
                      cargarDatos(e.target.value);
                    }}
                    className={`${input} py-1.5 text-xs sm:w-48`}
                  />
                  {filtroFechaCitas && (
                    <button
                      onClick={() => {
                        setFiltroFechaCitas('');
                        cargarDatos('');
                      }}
                      className={`${btnSecondary} px-3 py-1.5 text-xs`}
                    >
                      Ver todas
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setFiltroFechaCitas(hoyStr);
                      cargarDatos(hoyStr);
                    }}
                    className={`${btnSecondary} px-3 py-1.5 text-xs`}
                  >
                    Hoy
                  </button>
                </div>

                {/* Selector Vista Lista vs Vista Calendario */}
                <div className="flex items-center rounded-lg border border-axioma-200 bg-axioma-50/70 p-1">
                  <button
                    type="button"
                    onClick={() => setVistaAgenda('lista')}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${vistaAgenda === 'lista' ? 'bg-white text-axiomaText-ink shadow-sm' : 'text-axiomaText-soft hover:text-axiomaText-ink'}`}
                  >
                    <List className="h-3.5 w-3.5" />
                    <span>Vista Lista</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVistaAgenda('calendario')}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${vistaAgenda === 'calendario' ? 'bg-white text-axiomaText-ink shadow-sm' : 'text-axiomaText-soft hover:text-axiomaText-ink'}`}
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    <span>Vista Calendario</span>
                  </button>
                </div>
              </div>

              {/* VISTA LISTA */}
              {vistaAgenda === 'lista' && (
                <div className={`${card} overflow-hidden`}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1050px] text-left text-sm text-axiomaText-soft">
                    <thead className="border-b border-axioma-100 bg-axioma-50">
                      <tr>
                        <th className={thClase}>Paciente</th>
                        <th className={thClase}>Terapeuta</th>
                        <th className={thClase}>Horario de consulta</th>
                        <th className={thClase}>Paquete asignado</th>
                        <th className={thClase}>Predicción ML</th>
                        <th className={thClase}>Estado</th>
                        <th className={`${thClase} text-right`}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-axioma-100">
                      {citasFiltradas.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center text-axiomaText-soft">
                            {cargando ? 'Cargando agenda...' : 'No se encontraron citas para el criterio seleccionado.'}
                          </td>
                        </tr>
                      ) : (
                        citasFiltradas.map((c) => (
                          <tr key={c.id} className="transition-colors hover:bg-axioma-50">
                            <td className={tdClase}>
                              <p className="font-semibold text-axiomaText-ink">{c.paciente?.nombres} {c.paciente?.apellidos}</p>
                              <span className="text-xs tabular-nums text-axiomaText-soft">DNI: {c.paciente?.dni}</span>
                            </td>
                            <td className={tdClase}>
                              <p className="font-medium text-axiomaText-ink">{c.psicologo?.nombres} {c.psicologo?.apellidos}</p>
                              <span className="text-xs text-axiomaText-soft">{c.psicologo?.especialidad}</span>
                            </td>
                            <td className={tdClase}>
                              <p className="font-medium text-axiomaText-ink">{fechaCorta(c.fechaHoraInicio)}</p>
                              <span className="text-xs tabular-nums text-axiomaText-soft">
                                {horaCorta(c.fechaHoraInicio)} - {horaCorta(c.fechaHoraFin)}
                              </span>
                              {c.modalidad === 'VIRTUAL' && c.enlaceVideo && (
                                <div className="mt-1 flex items-center gap-1">
                                  <a
                                    href={c.enlaceVideo}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-200"
                                  >
                                    <Video className="h-3 w-3" />
                                    <span>Google Meet</span>
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => abrirDetalleCita(c)}
                                    className="rounded border border-sky-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 hover:bg-sky-50"
                                  >
                                    Editar Meet
                                  </button>
                                </div>
                              )}
                              {c.modalidad === 'VIRTUAL' && !c.enlaceVideo && (
                                <div className="mt-1">
                                  <button
                                    type="button"
                                    onClick={() => abrirDetalleCita(c)}
                                    className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                                  >
                                    <Video className="h-3 w-3" />
                                    <span>Asignar Meet</span>
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className={tdClase}>
                              {c.paquetePaciente ? (
                                <span className={`${pastilla} bg-axioma-100 text-axioma-800`}>
                                  Sesión {c.paquetePaciente.sesionesConsumidas + 1} de {c.paquetePaciente.sesionesTotales}
                                </span>
                              ) : (
                                <div className="flex flex-col items-start gap-1">
                                  <span className="text-xs font-medium text-axiomaText-ink">
                                    {c.tipoCita === 'EVALUACION' ? 'Evaluación (S/. 80)' : 'Sesión individual (S/. 70)'}
                                  </span>
                                  {c.pago ? (
                                    <span className="inline-flex items-center rounded-tag border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                      ✓ PAGADA (S/. {Number(c.pago.monto).toFixed(2)})
                                    </span>
                                  ) : c.estado !== 'CANCELADA' && c.estado !== 'REPROGRAMADA' ? (
                                    <span className="inline-flex items-center rounded-tag border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                      PAGO PENDIENTE
                                    </span>
                                  ) : null}
                                </div>
                              )}
                            </td>
                            <td className={tdClase}>
                              <span className={`${pastilla} ${claseRiesgo(c.nivelRiesgoInasistencia)}`}>
                                {c.nivelRiesgoInasistencia === 'ALTO'
                                  ? 'Riesgo alto'
                                  : c.nivelRiesgoInasistencia === 'MEDIO'
                                    ? 'Riesgo medio'
                                    : 'Riesgo bajo'}{' '}
                                ({Math.round(c.probabilidadInasistencia * 100)}%)
                              </span>
                            </td>
                            <td className={tdClase}>
                              <span className={`${pastilla} ${claseEstadoCita(c.estado)}`}>{c.estado}</span>
                            </td>
                            <td className={`${tdClase} text-right`}>
                              <div className="flex items-center justify-end gap-1.5">
                                {!c.paquetePaciente && !c.pago && c.estado !== 'CANCELADA' && c.estado !== 'REPROGRAMADA' && (
                                  <button
                                    type="button"
                                    disabled={procesando}
                                    onClick={() => abrirModalRegistrarPagoCita(c)}
                                    title="Registrar pago de sesión individual o evaluación"
                                    className="inline-flex items-center gap-1 rounded-button bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <CreditCard className="h-3.5 w-3.5" />
                                    <span>Cobrar S/. {c.tipoCita === 'EVALUACION' ? '80' : '70'}</span>
                                  </button>
                                )}
                                {c.estado === 'PROGRAMADA' && (
                                  <>
                                    <button
                                      disabled={procesando}
                                      onClick={() => handleMarcarAsistencia(c)}
                                      className={`${btnPrimary} px-3 py-1.5 text-xs disabled:opacity-50 disabled:cursor-not-allowed`}
                                    >
                                      Asistencia
                                    </button>
                                    <button
                                      disabled={procesando}
                                      onClick={() => abrirModalReprogramar(c)}
                                      title="Reprogramar fecha/hora"
                                      className={`${btnSecondary} px-2.5 py-1.5 text-xs disabled:opacity-50 disabled:cursor-not-allowed`}
                                    >
                                      Reprogramar
                                    </button>
                                  </>
                                )}
                                {usuario?.rol === 'ADMINISTRADOR' && (c.estado === 'ATENDIDA' || c.estado === 'NO_ASISTIO' || c.estado === 'CANCELADA') && (
                                  <button
                                    disabled={procesando}
                                    onClick={() => handleRevertirCita(c)}
                                    title="Revertir cita y restituir 1 sesión al paquete del paciente"
                                    className="rounded-button border border-purple-200 bg-purple-50 px-2.5 py-1.5 text-xs font-semibold text-purple-700 transition-colors hover:bg-purple-100 disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    Revertir
                                  </button>
                                )}
                                <button
                                  onClick={() =>
                                    esAdmin
                                      ? abrirAuditoriaParaEntidad(c.id, 'EvolucionClinica')
                                      : abrirModalNota(c)
                                  }
                                  title={
                                    esAdmin
                                      ? 'RN-26 / RN-49: El administrador consulta la trazabilidad de auditoría sin acceder al texto clínico SOAP'
                                      : 'Ver evolución clínica SOAP'
                                  }
                                  className={`${btnSecondary} whitespace-nowrap px-3 py-1.5 text-xs`}
                                >
                                  {esAdmin ? 'Auditoría SOAP' : 'Nota SOAP'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

              {/* VISTA CALENDARIO SEMANAL */}
              {vistaAgenda === 'calendario' && (
                <div className={`${card} p-5 space-y-4`}>
                  {/* Cabecera de Navegación de Semana */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-axioma-100 pb-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navegarSemana(-7)}
                        className={`${btnSecondary} p-2 text-xs`}
                        title="Semana anterior"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => irSemanaActual()}
                        className={`${btnSecondary} px-3 py-1.5 text-xs font-semibold`}
                      >
                        Semana actual
                      </button>
                      <button
                        type="button"
                        onClick={() => navegarSemana(7)}
                        className={`${btnSecondary} p-2 text-xs`}
                        title="Semana siguiente"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                      <span className="font-display text-sm font-semibold text-axiomaText-ink ml-2">
                        {diasSemanaCalendario[0].toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })} — {diasSemanaCalendario[6].toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>

                    {/* Leyenda de Colores */}
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="flex items-center gap-1.5 text-axiomaText-soft">
                        <span className="h-3 w-3 rounded-sm border border-emerald-400 bg-emerald-100" />
                        <span>Atendida</span>
                      </span>
                      <span className="flex items-center gap-1.5 text-axiomaText-soft">
                        <span className="h-3 w-3 rounded-sm border border-blue-400 bg-blue-100" />
                        <span>Programada Presencial</span>
                      </span>
                      <span className="flex items-center gap-1.5 text-axiomaText-soft">
                        <span className="h-3 w-3 rounded-sm border border-sky-400 bg-sky-100 ring-1 ring-sky-300" />
                        <span>Programada Virtual</span>
                      </span>
                      <span className="flex items-center gap-1.5 text-axiomaText-soft">
                        <span className="h-3 w-3 rounded-sm border border-rose-400 bg-rose-100" />
                        <span>Cancelada / No asistió</span>
                      </span>
                    </div>
                  </div>

                  {/* Grilla Semanal */}
                  <div className="overflow-x-auto">
                    <div className="min-w-[900px]">
                      {/* Cabecera de Días (7 columnas) */}
                      <div className="grid grid-cols-8 border-b border-axioma-200 text-center text-xs font-semibold">
                        <div className="p-2.5 text-axiomaText-soft border-r border-axioma-100 bg-slate-50/70">Hora</div>
                        {diasSemanaCalendario.map((dia, idx) => {
                          const esHoy = fechaYmdLocal(dia.toISOString()) === hoyStr;
                          const nombresDias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
                          return (
                            <div
                              key={idx}
                              className={`p-2.5 border-r border-axioma-100 last:border-r-0 ${
                                esHoy ? 'bg-axioma-100/70 text-axioma-900 font-bold' : 'text-axiomaText-ink bg-slate-50/40'
                              }`}
                            >
                              <div>{nombresDias[idx]}</div>
                              <div className={`mt-0.5 text-[11px] font-normal ${esHoy ? 'text-axioma-800 font-bold' : 'text-axiomaText-soft'}`}>
                                {dia.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Filas de Horas */}
                      {horasJornada.map((horaStr) => (
                        <div key={horaStr} className="grid grid-cols-8 border-b border-axioma-100 min-h-[82px]">
                          {/* Etiqueta de Hora */}
                          <div className="p-2 border-r border-axioma-100 text-[11px] font-medium text-axiomaText-soft flex items-start justify-center bg-slate-50/50">
                            {horaStr}
                          </div>

                          {/* Celdas de cada día */}
                          {diasSemanaCalendario.map((diaDate, colIdx) => {
                            const diaYmd = fechaYmdLocal(diaDate.toISOString());
                            const fuente = todasLasCitas && todasLasCitas.length > 0 ? todasLasCitas : citas;
                            const citasEnSlot = fuente.filter((c) => {
                              const cYmd = fechaYmdLocal(c.fechaHoraInicio);
                              const cHor = horaHmLocal(c.fechaHoraInicio);
                              return cYmd === diaYmd && cHor.startsWith(horaStr.slice(0, 2));
                            });

                            return (
                              <div
                                key={colIdx}
                                className="p-1 border-r border-axioma-100 last:border-r-0 space-y-1 bg-white hover:bg-slate-50/40 transition-colors"
                              >
                                {citasEnSlot.map((c) => {
                                  const esAtendida = c.estado === 'ATENDIDA';
                                  const esCancelada = c.estado === 'CANCELADA' || c.estado === 'NO_ASISTIO';
                                  const esVirtual = c.modalidad === 'VIRTUAL';

                                  let colorClase = 'border-blue-300 bg-blue-100/90 text-blue-950 hover:bg-blue-200';
                                  if (esAtendida) {
                                    colorClase = 'border-emerald-300 bg-emerald-100/90 text-emerald-950 hover:bg-emerald-200';
                                  } else if (esCancelada) {
                                    colorClase = 'border-rose-300 bg-rose-100/90 text-rose-950 hover:bg-rose-200';
                                  } else if (esVirtual) {
                                    colorClase = 'border-sky-300 bg-sky-100/90 text-sky-950 hover:bg-sky-200 ring-1 ring-sky-300';
                                  }

                                  return (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() => abrirDetalleCita(c)}
                                      className={`w-full text-left p-1.5 rounded-lg border text-xs shadow-sm transition-transform hover:scale-[1.02] cursor-pointer ${colorClase}`}
                                    >
                                      <div className="font-bold truncate text-[11px] leading-tight">
                                        {c.paciente ? `${c.paciente.nombres} ${c.paciente.apellidos?.split(' ')[0]}` : 'Paciente'}
                                      </div>
                                      <div className="text-[10px] opacity-80 truncate">
                                        {c.psicologo?.nombres?.split(' ')[0]}
                                      </div>
                                      <div className="mt-1 flex items-center justify-between text-[9px] font-semibold opacity-90">
                                        <span>{horaCorta(c.fechaHoraInicio)}</span>
                                        {esVirtual ? <span className="text-sky-700 font-bold">Virtual</span> : <span>Presencial</span>}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ----------------- TAB: PSICÓLOGOS ----------------- */}
          {esAdmin && tabActiva === 'psicologos' && (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {psicologos.map((p) => (
                <div key={p.id} className={`${card} p-6`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-xl font-medium tracking-heading text-axiomaText-ink">
                        {p.nombres} {p.apellidos}
                      </h3>
                      <p className="text-sm text-axiomaText-soft">
                        {p.especialidad || 'Psicoterapia Cognitivo-Conductual'}
                      </p>
                    </div>
                    <span className={`${pastilla} bg-axioma-100 tabular-nums text-axioma-800`}>
                      {p.numeroColegiatura || 'C.Ps.P.'}
                    </span>
                  </div>
                  <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-axiomaText-soft">
                    {p.biografia || 'Especialista en intervención clínica y salud mental preventiva.'}
                  </p>
                  <div className="mt-3 flex items-center gap-1.5 rounded bg-axioma-50 px-2.5 py-1 text-xs text-axioma-800">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-axioma-600" />
                    <span>
                      {p.disponibilidades && p.disponibilidades.length > 0
                        ? `Atención: ${p.disponibilidades.length} días activos (Lun-Vie ${p.disponibilidades[0]?.horaInicio || '09:00'} a ${p.disponibilidades[0]?.horaFin || '18:00'})`
                        : 'Horario: Lun-Vie 09:00 - 18:00 | Sáb 09:00 - 13:00'}
                    </span>
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-axioma-100 pt-4 text-sm">
                    <span className="tabular-nums text-axiomaText-soft">DNI: {p.dni}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-axioma-700">S/. {p.tarifaPorSesion || 80} / sesión</span>
                      <button
                        type="button"
                        onClick={() => abrirModalEditarPsicologo(p)}
                        className={`${btnSecondary} px-2.5 py-1 text-xs`}
                      >
                        Editar horario
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ----------------- TAB: PACIENTES ----------------- */}
          {esAdmin && tabActiva === 'pacientes' && (
            <div className="mt-6 space-y-4">
              {/* Buscador de Pacientes por DNI / Nombre (HU-07) */}
              <div className={`${card} flex items-center gap-3 p-4`}>
                <Search className="h-5 w-5 text-axiomaText-soft" />
                <input
                  type="text"
                  placeholder="Buscar paciente por DNI o nombres completos..."
                  value={filtroDniPaciente}
                  onChange={(e) => setFiltroDniPaciente(e.target.value)}
                  className="w-full bg-transparent text-sm text-axiomaText-ink outline-none placeholder:text-axiomaText-soft"
                />
                {filtroDniPaciente && (
                  <button onClick={() => setFiltroDniPaciente('')} className="text-xs text-axiomaText-soft hover:text-axiomaText-ink">
                    Limpiar
                  </button>
                )}
              </div>

              {/* Tabla Directorio Pacientes */}
              <div className={`${card} overflow-hidden`}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[850px] text-left text-sm text-axiomaText-soft">
                    <thead className="border-b border-axioma-100 bg-axioma-50">
                      <tr>
                        <th className={thClase}>DNI</th>
                        <th className={thClase}>Nombres y apellidos</th>
                        <th className={thClase}>Contacto</th>
                        <th className={thClase}>Paquete activo</th>
                        <th className={thClase}>Sesiones disponibles</th>
                        <th className={`${thClase} text-right`}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-axioma-100">
                      {pacientesFiltrados.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-6 py-12 text-center text-axiomaText-soft">
                            No se encontraron pacientes registrados con ese criterio.
                          </td>
                        </tr>
                      ) : (
                        pacientesFiltrados.map((pac) => {
                          const paqueteActivo = pac.paquetesPaciente?.[0];
                          return (
                            <tr key={pac.id} className="transition-colors hover:bg-axioma-50">
                              <td className={`${tdClase} font-semibold tabular-nums text-axioma-700`}>{pac.dni}</td>
                              <td className={`${tdClase} font-semibold text-axiomaText-ink`}>{pac.nombres} {pac.apellidos}</td>
                              <td className={tdClase}>{pac.telefono || pac.correo || 'N/A'}</td>
                              <td className={tdClase}>
                                {paqueteActivo ? (
                                  <div className="flex flex-col gap-1">
                                    <span className="font-semibold text-axiomaText-ink">{paqueteActivo.paquete?.nombre}</span>
                                    {paqueteActivo.estado === 'PENDIENTE_PAGO' ? (
                                      <span className="inline-flex items-center gap-1 w-fit rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-300">
                                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                                        PENDIENTE PAGO
                                      </span>
                                    ) : paqueteActivo.estado === 'VENCIDO' ? (
                                      <span className="inline-flex items-center gap-1 w-fit rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800 ring-1 ring-rose-300">
                                        VENCIDO
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 w-fit rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-300">
                                        ACTIVO
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-xs text-axiomaText-soft">Sin paquete asignado</span>
                                )}
                              </td>
                              <td className={tdClase}>
                                {paqueteActivo ? (
                                  <div className="flex flex-col items-start gap-1">
                                    <span className={`${pastilla} ${paqueteActivo.estado === 'PENDIENTE_PAGO' ? 'bg-amber-100 text-amber-900 font-bold' : 'bg-axioma-100 text-axioma-800'}`}>
                                      {paqueteActivo.sesionesRestantes} sesiones
                                    </span>
                                    {paqueteActivo.estado === 'ACTIVO' && paqueteActivo.sesionesRestantes > 0 && paqueteActivo.sesionesRestantes <= 2 && (
                                      <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                        ⚠️ Por agotar (≤ 2 ses.)
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-xs">0</span>
                                )}
                              </td>
                              <td className={`${tdClase} text-right`}>
                                <div className="flex items-center justify-end gap-1.5">
                                  {paqueteActivo && paqueteActivo.estado === 'PENDIENTE_PAGO' && (
                                    <button
                                      onClick={() => abrirModalRegistrarPago(paqueteActivo, pac)}
                                      title="Registrar pago y activar paquete"
                                      className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500"
                                    >
                                      <CreditCard className="h-3.5 w-3.5" />
                                      Registrar Pago
                                    </button>
                                  )}
                                  <button
                                    onClick={() => abrirModalEditarPaciente(pac)}
                                    title="Modificar datos del paciente"
                                    className={`${btnSecondary} px-2.5 py-1.5 text-xs`}
                                  >
                                    Editar
                                  </button>
                                  <button
                                    onClick={() => abrirModalAsignarPaquete(pac)}
                                    title="Asignar paquete prepagado"
                                    className={`${btnPrimary} whitespace-nowrap px-2.5 py-1.5 text-xs`}
                                  >
                                    + Paquete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ----------------- TAB: PAQUETES ----------------- */}
          {esAdmin && tabActiva === 'paquetes' && (
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {catalogoPaquetes.map((pkg, idx) => (
                <div
                  key={pkg.id}
                  className={`flex flex-col justify-between rounded-card border p-7 shadow-card ${fondosPaquete[idx % fondosPaquete.length]}`}
                >
                  <div>
                    <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">{pkg.nombre}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-axiomaText-soft">{pkg.descripcion}</p>
                    <div className="mt-6 flex items-baseline">
                      <span className="text-4xl font-bold tracking-heading text-axiomaText-ink">S/. {pkg.precio}</span>
                      <span className="ml-2 text-sm text-axiomaText-soft">/ {pkg.cantidadSesiones} sesiones</span>
                    </div>
                  </div>
                  <div className="mt-6 border-t border-axioma-900/10 pt-4 text-xs font-medium text-axiomaText-soft">
                    Vigencia: {pkg.vigenciaDias} días para consumo
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ----------------- TAB: AUDITORÍA CLÍNICA (HU-35, RN-26, RN-49) ----------------- */}
          {esAdmin && tabActiva === 'auditoria' && (
            <div className="mt-6 space-y-4">
              <div className="rounded-card border border-axioma-200 bg-axioma-50/70 p-4 text-xs text-axioma-900">
                <p className="font-semibold">
                  Confidencialidad Clínica (RN-26 y RN-49) — Trazabilidad de Auditoría (HU-35)
                </p>
                <p className="mt-1 text-axiomaText-soft">
                  El administrador supervisa quién, cuándo, desde qué IP y qué operación se ejecutó sobre las historias clínicas o citas, sin exponer el contenido textual confidencial de las notas SOAP.
                </p>
              </div>

              <div className={`${card} p-4`}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-axiomaText-soft">Desde</label>
                    <input
                      type="date"
                      value={filtrosAuditoria.fechaDesde}
                      onChange={(e) => setFiltrosAuditoria({ ...filtrosAuditoria, fechaDesde: e.target.value })}
                      className={`${input} py-1.5 text-xs`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-axiomaText-soft">Hasta</label>
                    <input
                      type="date"
                      value={filtrosAuditoria.fechaHasta}
                      onChange={(e) => setFiltrosAuditoria({ ...filtrosAuditoria, fechaHasta: e.target.value })}
                      className={`${input} py-1.5 text-xs`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-axiomaText-soft">Acción</label>
                    <select
                      value={filtrosAuditoria.accion}
                      onChange={(e) => setFiltrosAuditoria({ ...filtrosAuditoria, accion: e.target.value })}
                      className={`${input} py-1.5 text-xs`}
                    >
                      <option value="">Todas las acciones</option>
                      <option value="CREAR_EVOLUCION">CREAR_EVOLUCION</option>
                      <option value="MODIFICAR_EVOLUCION">MODIFICAR_EVOLUCION</option>
                      <option value="LEER_EVOLUCION">LEER_EVOLUCION</option>
                      <option value="LEER_HISTORIA_CLINICA">LEER_HISTORIA_CLINICA</option>
                      <option value="REVERTIR_CITA">REVERTIR_CITA</option>
                      <option value="REGISTRAR_PAGO_CITA">REGISTRAR_PAGO_CITA</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-axiomaText-soft">Entidad</label>
                    <select
                      value={filtrosAuditoria.entidadAfectada}
                      onChange={(e) => setFiltrosAuditoria({ ...filtrosAuditoria, entidadAfectada: e.target.value })}
                      className={`${input} py-1.5 text-xs`}
                    >
                      <option value="">Todas las entidades</option>
                      <option value="EvolucionClinica">EvolucionClinica</option>
                      <option value="Paciente">Paciente</option>
                      <option value="Cita">Cita</option>
                      <option value="Pago">Pago</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-axiomaText-soft">ID Usuario</label>
                    <input
                      type="text"
                      placeholder="Filtrar por usuarioId..."
                      value={filtrosAuditoria.usuarioId}
                      onChange={(e) => setFiltrosAuditoria({ ...filtrosAuditoria, usuarioId: e.target.value })}
                      className={`${input} py-1.5 text-xs`}
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      disabled={cargandoAuditoria}
                      onClick={() => cargarLogsAuditoria(filtrosAuditoria)}
                      className={`${btnPrimary} w-full py-1.5 text-xs`}
                    >
                      {cargandoAuditoria ? 'Filtrando...' : 'Aplicar filtros'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const limpios = {
                          fechaDesde: '',
                          fechaHasta: '',
                          accion: '',
                          usuarioId: '',
                          entidadAfectada: '',
                        };
                        setFiltrosAuditoria(limpios);
                        cargarLogsAuditoria(limpios);
                      }}
                      className={`${btnSecondary} px-2.5 py-1.5 text-xs`}
                    >
                      Limpiar
                    </button>
                  </div>
                </div>
              </div>

              <div className={`${card} overflow-hidden`}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-sm text-axiomaText-soft">
                    <thead className="border-b border-axioma-100 bg-axioma-50">
                      <tr>
                        <th className={thClase}>Fecha y Hora</th>
                        <th className={thClase}>Usuario</th>
                        <th className={thClase}>Acción</th>
                        <th className={thClase}>Entidad / ID</th>
                        <th className={thClase}>IP Cliente</th>
                        <th className={thClase}>Detalle de Operación</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-axioma-100">
                      {logsAuditoria.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-6 py-12 text-center text-axiomaText-soft">
                            {cargandoAuditoria
                              ? 'Consultando registros de auditoría...'
                              : 'No se encontraron registros de auditoría para los filtros seleccionados.'}
                          </td>
                        </tr>
                      ) : (
                        logsAuditoria.map((log) => (
                          <tr key={log.id} className="transition-colors hover:bg-axioma-50">
                            <td className={`${tdClase} whitespace-nowrap text-xs tabular-nums text-axiomaText-ink`}>
                              {fechaCorta(log.fecha)} • {horaCorta(log.fecha)}
                            </td>
                            <td className={tdClase}>
                              <p className="font-semibold text-xs text-axiomaText-ink">
                                {log.usuario?.correo || log.usuarioId}
                              </p>
                              <span className="text-[11px] text-axioma-700 font-medium">
                                {log.usuario?.rol || 'USUARIO'}
                              </span>
                            </td>
                            <td className={tdClase}>
                              <span className="inline-flex items-center rounded-tag bg-axioma-100 px-2.5 py-0.5 text-xs font-bold text-axioma-800">
                                {log.accion}
                              </span>
                            </td>
                            <td className={tdClase}>
                              <span className="font-semibold text-xs text-axiomaText-ink">{log.entidadAfectada}</span>
                              <span className="block font-mono text-[11px] text-axiomaText-soft truncate max-w-[180px]">
                                {log.entidadId}
                              </span>
                            </td>
                            <td className={`${tdClase} font-mono text-xs`}>
                              {log.ip || 'Local / Interna'}
                            </td>
                            <td className={`${tdClase} text-xs text-axiomaText-ink`}>
                              {log.detalles}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>


      {/* ========================================================================= */}
      {/* MODAL DETALLES DE CITA DESDE EL CALENDARIO (ADMIN) */}
      {/* ========================================================================= */}
      {mostrarModalDetalle && citaSeleccionadaParaDetalle && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-lg`} role="dialog" aria-modal="true">
              <div className="flex items-start justify-between border-b border-axioma-100 pb-3">
                <div>
                  <span className={`inline-block mb-1 ${pastilla} ${claseEstadoCita(citaSeleccionadaParaDetalle.estado)}`}>
                    {citaSeleccionadaParaDetalle.estado}
                  </span>
                  <h3 className="font-display text-xl font-medium tracking-heading text-axiomaText-ink">
                    Ficha de Consulta Médica
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setMostrarModalDetalle(false)}
                  className="rounded-full p-1 text-axiomaText-soft hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-sm">
                <div className="rounded-card-sm bg-slate-50 p-3.5 border border-slate-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-axiomaText-soft font-semibold">Paciente:</span>
                    <span className="font-bold text-axiomaText-ink text-sm">
                      {citaSeleccionadaParaDetalle.paciente ? `${citaSeleccionadaParaDetalle.paciente.nombres} ${citaSeleccionadaParaDetalle.paciente.apellidos}` : 'Paciente'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-axiomaText-soft font-semibold">DNI:</span>
                    <span className="text-axiomaText-ink text-xs">{citaSeleccionadaParaDetalle.paciente?.dni || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-axiomaText-soft font-semibold">Terapeuta tratante:</span>
                    <span className="font-semibold text-axiomaText-ink text-xs">
                      {citaSeleccionadaParaDetalle.psicologo ? `${citaSeleccionadaParaDetalle.psicologo.nombres} ${citaSeleccionadaParaDetalle.psicologo.apellidos}` : 'Terapeuta'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-axiomaText-soft font-semibold">Fecha y Horario:</span>
                    <span className="font-semibold text-axioma-800 text-xs">
                      {fechaCorta(citaSeleccionadaParaDetalle.fechaHoraInicio)} ({horaCorta(citaSeleccionadaParaDetalle.fechaHoraInicio)} - {horaCorta(citaSeleccionadaParaDetalle.fechaHoraFin)})
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-axiomaText-soft font-semibold">Modalidad:</span>
                    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-bold ${citaSeleccionadaParaDetalle.modalidad === 'VIRTUAL' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-800'}`}>
                      {citaSeleccionadaParaDetalle.modalidad === 'VIRTUAL' ? 'Virtual (Meet)' : 'Presencial'}
                    </span>
                  </div>
                  {citaSeleccionadaParaDetalle.enlaceVideo && (
                    <div className="pt-2 border-t border-slate-200">
                      <a
                        href={citaSeleccionadaParaDetalle.enlaceVideo}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-button bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 shadow-sm"
                      >
                        <Video className="h-4 w-4" />
                        <span>Unirse a Videollamada (Google Meet)</span>
                      </a>
                    </div>
                  )}
                  {citaSeleccionadaParaDetalle.modalidad === 'VIRTUAL' && !citaSeleccionadaParaDetalle.enlaceVideo && (
                    <div className="pt-2 border-t border-slate-200">
                      <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                        Enlace de Google Meet aún no configurado para esta sesión virtual.
                      </p>
                    </div>
                  )}
                  {citaSeleccionadaParaDetalle.modalidad === 'VIRTUAL' && (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <label className="block text-[11px] font-semibold text-axiomaText-soft">
                        Configurar / editar enlace Google Meet (https://meet.google.com/...):
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          value={enlaceVideoDetalle}
                          onChange={(e) => setEnlaceVideoDetalle(e.target.value)}
                          placeholder="https://meet.google.com/abc-defg-hij"
                          className={`${input} py-1.5 text-xs`}
                        />
                        <button
                          type="button"
                          disabled={guardandoEnlaceVideo}
                          onClick={handleGuardarEnlaceVideoDetalle}
                          className={`${btnPrimary} shrink-0 px-3 py-1.5 text-xs disabled:opacity-50`}
                        >
                          {guardandoEnlaceVideo ? 'Guardando...' : 'Guardar Meet'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <span className="text-xs font-semibold text-axiomaText-soft">Motivo de consulta:</span>
                  <p className="mt-1 text-xs text-axiomaText-ink bg-white p-2.5 rounded border border-axioma-100">
                    {citaSeleccionadaParaDetalle.motivoConsulta || 'Consulta terapéutica regular'}
                  </p>
                </div>
              </div>

              {/* Acciones */}
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-axioma-100 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    const c = citaSeleccionadaParaDetalle;
                    setMostrarModalDetalle(false);
                    if (esAdmin) {
                      abrirAuditoriaParaEntidad(c.id, 'EvolucionClinica');
                    } else {
                      abrirModalNota(c);
                    }
                  }}
                  className={`${btnSecondary} px-3 py-1.5 text-xs`}
                >
                  {esAdmin ? 'Auditoría SOAP' : 'Nota SOAP'}
                </button>

                {citaSeleccionadaParaDetalle.estado === 'PROGRAMADA' && (
                  <>
                    <button
                      type="button"
                      disabled={procesando}
                      onClick={() => {
                        const c = citaSeleccionadaParaDetalle;
                        setMostrarModalDetalle(false);
                        handleMarcarAsistencia(c);
                      }}
                      className={`${btnPrimary} px-3 py-1.5 text-xs disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      Asistencia
                    </button>
                    <button
                      type="button"
                      disabled={procesando}
                      onClick={() => {
                        const c = citaSeleccionadaParaDetalle;
                        setMostrarModalDetalle(false);
                        abrirModalReprogramar(c);
                      }}
                      className={`${btnSecondary} px-3 py-1.5 text-xs disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      Reprogramar
                    </button>
                  </>
                )}

                {(citaSeleccionadaParaDetalle.estado === 'ATENDIDA' || citaSeleccionadaParaDetalle.estado === 'NO_ASISTIO' || citaSeleccionadaParaDetalle.estado === 'CANCELADA') && (
                  <button
                    type="button"
                    disabled={procesando}
                    onClick={() => {
                      const c = citaSeleccionadaParaDetalle;
                      setMostrarModalDetalle(false);
                      handleRevertirCita(c);
                    }}
                    className="rounded-button border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Revertir Cita
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMostrarModalDetalle(false)}
                  className={`${btnSecondary} px-3 py-1.5 text-xs`}
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: AGENDAR CITA CON FILTRADO EN TIEMPO REAL DE HORARIOS OCUPADOS */}
      {/* ========================================================================= */}
      {mostrarModalCita && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-2xl max-h-[92vh] overflow-y-auto`} role="dialog" aria-modal="true">
              <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Agendar cita en agenda central
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-axiomaText-soft">
                Horario hábil: Lun-Vie (9am-6pm) | Sáb (9am-1pm). Intervalos de 50 minutos.
              </p>

              <form onSubmit={handleCrearCita} className="mt-6 space-y-4">
                {errorModalCita && (
                  <div className="rounded-card-sm border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-700">
                    {errorModalCita}
                  </div>
                )}

                <div>
                  <label htmlFor="pacienteId" className={label}>Paciente</label>
                  <select
                    id="pacienteId"
                    required
                    value={formCita.pacienteId}
                    onChange={(e) => {
                      const nuevoPacienteId = e.target.value;
                      const pac = pacientes.find((p) => p.id === nuevoPacienteId);
                      const pkActivo = pac?.paquetesPaciente?.find(
                        (pk: any) => pk.estado === 'ACTIVO' && pk.sesionesRestantes > 0
                      );
                      const psiDestino = pkActivo?.psicologoId ? pkActivo.psicologoId : formCita.psicologoId;
                      setErrorModalCita(null);
                      setFormCita({
                        ...formCita,
                        pacienteId: nuevoPacienteId,
                        psicologoId: psiDestino,
                        horarioIndex: primerHorarioDisponibleIndex(psiDestino, formCita.fecha),
                      });
                    }}
                    className={input}
                  >
                    <option value="">Seleccione paciente...</option>
                    {pacientes.map((p) => (
                      <option key={p.id} value={p.id}>{p.nombres} {p.apellidos} ({p.dni})</option>
                    ))}
                  </select>

                  {formCita.pacienteId && (
                    <>
                      {paqueteActivoCita ? (
                        <div className="mt-2 rounded-card-sm border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                          🎟️ Paquete activo: {paqueteActivoCita.paquete?.nombre || 'Paquete terapéutico'} - {paqueteActivoCita.sesionesRestantes} sesiones restantes
                        </div>
                      ) : paquetePendienteCita ? (
                        <div className="mt-2 rounded-card-sm border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                          ⚠️ Paquete pendiente de pago (No se podrá agendar hasta confirmar el pago)
                        </div>
                      ) : (
                        <p className="mt-1.5 text-xs text-axiomaText-soft">
                          Sin paquete activo. Se agendará como sesión individual
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div>
                  <label htmlFor="psicologoId" className={label}>Terapeuta colegiado</label>
                  <select
                    id="psicologoId"
                    required
                    value={formCita.psicologoId}
                    onChange={(e) => {
                      const nuevoPsiId = e.target.value;
                      setErrorModalCita(null);
                      setFormCita({
                        ...formCita,
                        psicologoId: nuevoPsiId,
                        horarioIndex: primerHorarioDisponibleIndex(nuevoPsiId, formCita.fecha),
                      });
                    }}
                    className={input}
                  >
                    <option value="">Seleccione terapeuta...</option>
                    {psicologos.map((p) => (
                      <option key={p.id} value={p.id}>{p.nombres} {p.apellidos} - {p.especialidad}</option>
                    ))}
                  </select>

                  {psicologoVinculadoId && formCita.psicologoId === psicologoVinculadoId && (
                    <p className="mt-1.5 text-xs font-medium text-emerald-700">
                      El paquete está vinculado a este terapeuta
                    </p>
                  )}
                  {psicologoVinculadoId && formCita.psicologoId && formCita.psicologoId !== psicologoVinculadoId && (
                    <div className="mt-2 rounded-card-sm border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      El paquete de este paciente está vinculado al Dr(a). {nombrePsicologoVinculado}. Para cambiar de terapeuta, solicite una transferencia de caso
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 rounded-card-sm border border-axioma-200/80 bg-axioma-50/40 p-4 sm:grid-cols-12">
                  {/* Lado izquierdo: Calendario / Selector de Fecha */}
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
                            horarioIndex: primerHorarioDisponibleIndex(formCita.psicologoId, nuevaFecha),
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
                    {obtenerHorariosPsicologo(formCita.fecha, formCita.psicologoId).length === 0 ? (
                      <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-xs font-medium text-amber-800">
                        El terapeuta o el centro no tiene horarios de atención disponibles en esta fecha.
                      </div>
                    ) : (
                      <>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          {obtenerHorariosPsicologo(formCita.fecha, formCita.psicologoId).map((h, i) => {
                            const ocupado = esSlotOcupado(formCita.psicologoId, formCita.fecha, h.inicio);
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
                  <label htmlFor="motivo" className={label}>Motivo de consulta</label>
                  <input
                    id="motivo"
                    type="text"
                    placeholder="Ej. Terapia por cuadro de ansiedad generalizada"
                    value={formCita.motivoConsulta}
                    onChange={(e) => setFormCita({ ...formCita, motivoConsulta: e.target.value })}
                    className={input}
                  />
                </div>

                <div>
                  <label className={label}>Modalidad de atención</label>
                  <div className="grid grid-cols-2 gap-3 mt-1">
                    <label className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-xs font-semibold transition ${formCita.modalidad === 'PRESENCIAL' ? 'border-axioma-600 bg-axioma-50 text-axioma-900 ring-1 ring-axioma-600' : 'border-axioma-200 bg-white text-axiomaText-soft hover:bg-slate-50'}`}>
                      <input
                        type="radio"
                        name="modalidadCitaAdmin"
                        value="PRESENCIAL"
                        checked={formCita.modalidad === 'PRESENCIAL'}
                        onChange={() => setFormCita({ ...formCita, modalidad: 'PRESENCIAL' })}
                        className="text-axioma-600 focus:ring-axioma-500"
                      />
                      <span>🏢 Presencial</span>
                    </label>
                    <label className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-xs font-semibold transition ${formCita.modalidad === 'VIRTUAL' ? 'border-sky-600 bg-sky-50 text-sky-900 ring-1 ring-sky-600' : 'border-axioma-200 bg-white text-axiomaText-soft hover:bg-slate-50'}`}>
                      <input
                        type="radio"
                        name="modalidadCitaAdmin"
                        value="VIRTUAL"
                        checked={formCita.modalidad === 'VIRTUAL'}
                        onChange={() => setFormCita({ ...formCita, modalidad: 'VIRTUAL' })}
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span>📹 Virtual (Google Meet)</span>
                    </label>
                  </div>
                  {formCita.modalidad === 'VIRTUAL' && (
                    <div className="mt-3">
                      <label className={label}>Enlace real de Google Meet (opcional)</label>
                      <input
                        type="url"
                        value={formCita.enlaceVideo}
                        onChange={(e) => setFormCita({ ...formCita, enlaceVideo: e.target.value })}
                        placeholder="https://meet.google.com/abc-defg-hij"
                        className={input}
                      />
                      <p className="mt-1 text-[11px] text-axiomaText-soft">
                        Ingresa una sala real de https://meet.google.com/... o déjalo vacío si se asignará más adelante.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button type="button" disabled={procesando} onClick={() => setMostrarModalCita(false)} className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={procesando} className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {procesando ? 'Procesando...' : 'Confirmar reserva'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: REPROGRAMAR CITA CON FILTRADO EN TIEMPO REAL */}
      {/* ========================================================================= */}
      {mostrarModalReprogramar && citaSeleccionadaParaReprog && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-2xl max-h-[92vh] overflow-y-auto`} role="dialog" aria-modal="true">
              <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Reprogramar cita médica
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-axiomaText-soft">
                Paciente: <span className="font-semibold text-axiomaText-ink">{citaSeleccionadaParaReprog.paciente?.nombres} {citaSeleccionadaParaReprog.paciente?.apellidos}</span>
              </p>

              <form onSubmit={handleReprogramarCita} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 rounded-card-sm border border-axioma-200/80 bg-axioma-50/40 p-4 sm:grid-cols-12">
                  <div className="flex flex-col justify-between rounded-xl border border-axioma-200 bg-white p-3.5 shadow-sm sm:col-span-5">
                    <div>
                      <label htmlFor="fechaReprog" className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-axioma-800">
                        <Calendar className="h-3.5 w-3.5 text-axioma-600" />
                        <span>Nueva fecha</span>
                      </label>
                      <input
                        id="fechaReprog"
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
                              citaSeleccionadaParaReprog.psicologoId,
                              nuevaFecha,
                              citaSeleccionadaParaReprog.id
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
                        Sesiones de 50 min • Refrigerio 1:00 - 2:00 PM
                      </p>
                    </div>
                  </div>

                  <div className="sm:col-span-7">
                    <label className="block text-xs font-bold uppercase tracking-wider text-axioma-800">
                      Nuevo horario (50 min)
                    </label>
                    {obtenerHorariosPsicologo(formReprogramar.fecha, citaSeleccionadaParaReprog.psicologoId).length === 0 ? (
                      <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-xs font-medium text-amber-800">
                        El terapeuta o el centro no atiende en esta fecha.
                      </div>
                    ) : (
                      <>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          {obtenerHorariosPsicologo(formReprogramar.fecha, citaSeleccionadaParaReprog.psicologoId).map((h, i) => {
                            const ocupado = esSlotOcupado(
                              citaSeleccionadaParaReprog.psicologoId,
                              formReprogramar.fecha,
                              h.inicio,
                              citaSeleccionadaParaReprog.id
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
                  <label htmlFor="motivoReprog" className={label}>Motivo de reprogramación</label>
                  <input
                    id="motivoReprog"
                    type="text"
                    placeholder="Ej. Solicitud del paciente por motivos laborales"
                    value={formReprogramar.motivoReprogramacion}
                    onChange={(e) => setFormReprogramar({ ...formReprogramar, motivoReprogramacion: e.target.value })}
                    className={input}
                  />
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button type="button" disabled={procesando} onClick={() => setMostrarModalReprogramar(false)} className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={procesando} className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {procesando ? 'Procesando...' : 'Guardar reprogramación'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: NOTA DE EVOLUCIÓN CLÍNICA SOAP (MODO AUDITORÍA / SOLO LECTURA) */}
      {/* ========================================================================= */}
      {mostrarModalEvolucion && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-3xl max-h-[92vh] overflow-y-auto`} role="dialog" aria-modal="true">
              {/* BANNER AUDITORÍA */}
              <div className="mb-4 flex items-center gap-2 rounded-card-sm border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                <span className="text-base">🔒</span>
                <div>
                  <strong>Modo Auditoría: Solo lectura.</strong> Las notas clínicas no pueden ser modificadas por el administrador.
                </div>
              </div>

              <div className="flex items-start justify-between border-b border-axioma-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-axioma-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-axioma-800">
                      Registro SOAP
                    </span>
                    <h3 className="font-display text-xl font-medium tracking-heading text-axiomaText-ink">
                      Evolución Psicoterapéutica
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-axiomaText-soft">
                    Paciente: <strong className="text-axiomaText-ink">{citaSeleccionadaParaNota?.paciente?.nombres} {citaSeleccionadaParaNota?.paciente?.apellidos}</strong> • DNI: {citaSeleccionadaParaNota?.paciente?.dni || 'N/A'} • Sesión: {fechaCorta(citaSeleccionadaParaNota?.fechaHoraInicio)} ({horaCorta(citaSeleccionadaParaNota?.fechaHoraInicio)})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleImprimirReporte}
                  className="inline-flex items-center gap-1.5 rounded-button border border-axioma-200 bg-axioma-50 px-3 py-1.5 text-xs font-semibold text-axioma-800 transition-colors hover:bg-axioma-100 active:scale-[0.97]"
                  title="Imprimir o exportar ficha clínica a formato físico A4"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Imprimir Ficha</span>
                </button>
              </div>

              <div className="mt-4 space-y-4 text-left text-sm">
                <div>
                  <label className={label}>Motivo de consulta / Foco de sesión</label>
                  <input
                    type="text"
                    readOnly
                    value={formNota.motivoConsulta}
                    className={`${input} bg-slate-50 cursor-not-allowed text-axiomaText-ink`}
                  />
                </div>

                {/* SECCIÓN S: SUBJETIVO */}
                <div className="rounded-card border border-axioma-200 bg-axioma-50/40 p-3.5">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-axioma-700 text-xs font-bold text-white">
                      S
                    </span>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-axioma-900">
                      Subjetivo — Relato y Vivencia del Consultante
                    </h4>
                  </div>
                  <p className="mb-2 text-[11px] text-axioma-800/80">
                    Discurso verbal del paciente, motivo manifiesto, quejas principales y nivel autoreportado de malestar.
                  </p>
                  <textarea
                    rows={3}
                    readOnly
                    value={formNota.subjetivo || 'Sin registro subjetivo específico.'}
                    className={`${input} bg-slate-50 cursor-not-allowed resize-none text-axiomaText-ink`}
                  />
                </div>

                {/* SECCIÓN O: OBJETIVO */}
                <div className="rounded-card border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-700 text-xs font-bold text-white">
                      O
                    </span>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                      Objetivo — Examen Mental & Conducta Observada
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Afecto</label>
                      <input
                        type="text"
                        readOnly
                        value={formNota.afecto}
                        className={`${input} bg-white cursor-not-allowed text-axiomaText-ink`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Lenguaje / Discurso</label>
                      <input
                        type="text"
                        readOnly
                        value={formNota.lenguaje}
                        className={`${input} bg-white cursor-not-allowed text-axiomaText-ink`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Conducta y Actitud</label>
                      <input
                        type="text"
                        readOnly
                        value={formNota.conductaObservada}
                        className={`${input} bg-white cursor-not-allowed text-axiomaText-ink`}
                      />
                    </div>
                  </div>
                </div>

                {/* SECCIÓN A: ANÁLISIS */}
                <div className="rounded-card border border-amber-200 bg-amber-50/30 p-3.5">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-700 text-xs font-bold text-white">
                      A
                    </span>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                      Análisis — Interpretación Psicológica & Técnicas
                    </h4>
                  </div>
                  <div className="space-y-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-amber-900">
                        Interpretación clínica & respuesta a la intervención
                      </label>
                      <textarea
                        rows={2}
                        readOnly
                        value={formNota.analisis || 'Sin análisis clínico registrado.'}
                        className={`${input} bg-white cursor-not-allowed resize-none text-axiomaText-ink`}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-amber-900">Código CIE-10 / Diagnóstico</label>
                        <input
                          type="text"
                          readOnly
                          value={formNota.cie10}
                          className={`${input} bg-white cursor-not-allowed text-axiomaText-ink`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-amber-900">Técnicas psicoterapéuticas</label>
                        <input
                          type="text"
                          readOnly
                          value={formNota.tecnicasUtilizadas}
                          className={`${input} bg-white cursor-not-allowed text-axiomaText-ink`}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECCIÓN P: PLAN */}
                <div className="rounded-card border border-emerald-200 bg-emerald-50/30 p-3.5">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-700 text-xs font-bold text-white">
                      P
                    </span>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                      Plan — Tareas para Casa & Frecuencia
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-emerald-900">Tareas asignadas para casa</label>
                      <input
                        type="text"
                        readOnly
                        value={formNota.tareasCasa || 'Sin tareas asignadas'}
                        className={`${input} bg-white cursor-not-allowed text-axiomaText-ink`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-emerald-900">Frecuencia / Próxima sesión</label>
                      <input
                        type="text"
                        readOnly
                        value={formNota.proximaSesion}
                        className={`${input} bg-white cursor-not-allowed text-axiomaText-ink`}
                      />
                    </div>
                  </div>
                </div>

                {/* FOOTER */}
                <div className="flex flex-col gap-2.5 border-t border-axioma-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    onClick={handleImprimirReporte}
                    className="inline-flex items-center justify-center gap-1.5 rounded-button border border-axioma-300 bg-white px-3 py-2 text-xs font-semibold text-axiomaText-ink transition-colors hover:bg-axioma-50"
                  >
                    <Printer className="h-4 w-4 text-axioma-700" />
                    <span>Imprimir Ficha SOAP (A4)</span>
                  </button>

                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setMostrarModalEvolucion(false)}
                      className={`${btnSecondary} ${tamMd}`}
                    >
                      Cerrar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: REGISTRAR PSICÓLOGO (HU-02) */}
      {/* ========================================================================= */}
      {mostrarModalPsicologo && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-xl`} role="dialog" aria-modal="true">
              <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Registrar nuevo psicólogo
              </h3>
              <p className="mt-1 text-sm text-axiomaText-soft">
                Crea el perfil profesional y su cuenta de acceso al portal clínico.
              </p>

              <form onSubmit={handleCrearPsicologo} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-3">
                  <div>
                    <label className={`${label} whitespace-nowrap`}>DNI (8 dígitos)</label>
                    <input
                      type="text"
                      required
                      maxLength={8}
                      pattern="[0-9]{8}"
                      inputMode="numeric"
                      placeholder="74839201"
                      value={formPsicologo.dni}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, dni: e.target.value })}
                      className={input}
                    />
                    {formPsicologo.dni.length > 0 && !/^[0-9]{8}$/.test(formPsicologo.dni) && (
                      <p className="mt-1 text-xs font-medium text-red-600">El DNI debe tener 8 dígitos numéricos</p>
                    )}
                  </div>
                  <div>
                    <label className={`${label} whitespace-nowrap`}>Teléfono (9 dígitos)</label>
                    <input
                      type="tel"
                      required
                      maxLength={9}
                      pattern="[0-9]{9}"
                      inputMode="numeric"
                      placeholder="987654321"
                      value={formPsicologo.telefono}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, telefono: e.target.value })}
                      className={input}
                    />
                    {formPsicologo.telefono.length > 0 && !/^[0-9]{9}$/.test(formPsicologo.telefono) && (
                      <p className="mt-1 text-xs font-medium text-red-600">El teléfono debe tener 9 dígitos</p>
                    )}
                  </div>
                  <div>
                    <label className={`${label} whitespace-nowrap`}>N° Colegiatura</label>
                    <input
                      type="text"
                      required
                      placeholder="C.Ps.P. 12345"
                      value={formPsicologo.numeroColegiatura}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, numeroColegiatura: e.target.value })}
                      className={input}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Nombres</label>
                    <input
                      type="text"
                      required
                      value={formPsicologo.nombres}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, nombres: e.target.value })}
                      className={input}
                    />
                  </div>
                  <div>
                    <label className={label}>Apellidos</label>
                    <input
                      type="text"
                      required
                      value={formPsicologo.apellidos}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, apellidos: e.target.value })}
                      className={input}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Correo electrónico</label>
                    <input
                      type="email"
                      required
                      value={formPsicologo.correo}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, correo: e.target.value })}
                      className={input}
                    />
                  </div>
                  <div>
                    <label className={label}>Contraseña temporal</label>
                    <input
                      type="password"
                      required
                      value={formPsicologo.contrasena}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, contrasena: e.target.value })}
                      className={input}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={label}>Especialidad</label>
                    <select
                      required
                      value={formPsicologo.especialidad}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, especialidad: e.target.value })}
                      className={input}
                    >
                      {ESPECIALIDADES_CLINICAS.map((esp) => (
                        <option key={esp} value={esp}>
                          {esp}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={label}>Tarifa por sesión (S/.)</label>
                    <input
                      type="number"
                      value={formPsicologo.tarifaPorSesion}
                      onChange={(e) => setFormPsicologo({ ...formPsicologo, tarifaPorSesion: Number(e.target.value) })}
                      className={input}
                    />
                  </div>
                </div>

                {/* Sección Disponibilidad Horaria de Atención */}
                <div className="rounded-card-sm border border-axioma-200 bg-axioma-50 p-4">
                  <h4 className="text-sm font-semibold text-axiomaText-ink">Disponibilidad Horaria de Atención</h4>
                  <p className="mt-0.5 text-xs text-axiomaText-soft">Configura el rango de turnos que el psicólogo atenderá en el centro.</p>
                  
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-axiomaText-ink">Lunes a Viernes</label>
                      <div className="mt-1 flex items-center gap-1.5 text-xs">
                        <input
                          type="text"
                          value={formPsicologo.horaInicioLV}
                          onChange={(e) => setFormPsicologo({ ...formPsicologo, horaInicioLV: e.target.value })}
                          className="w-16 rounded border border-axioma-200 bg-white px-2 py-1 text-center font-medium"
                          placeholder="09:00"
                        />
                        <span className="text-axiomaText-soft">a</span>
                        <input
                          type="text"
                          value={formPsicologo.horaFinLV}
                          onChange={(e) => setFormPsicologo({ ...formPsicologo, horaFinLV: e.target.value })}
                          className="w-16 rounded border border-axioma-200 bg-white px-2 py-1 text-center font-medium"
                          placeholder="18:00"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-axiomaText-ink">Sábados</label>
                      <div className="mt-1 flex items-center gap-1.5 text-xs">
                        <input
                          type="text"
                          value={formPsicologo.horaInicioSabado}
                          onChange={(e) => setFormPsicologo({ ...formPsicologo, horaInicioSabado: e.target.value })}
                          className="w-16 rounded border border-axioma-200 bg-white px-2 py-1 text-center font-medium"
                          placeholder="09:00"
                        />
                        <span className="text-axiomaText-soft">a</span>
                        <input
                          type="text"
                          value={formPsicologo.horaFinSabado}
                          onChange={(e) => setFormPsicologo({ ...formPsicologo, horaFinSabado: e.target.value })}
                          className="w-16 rounded border border-axioma-200 bg-white px-2 py-1 text-center font-medium"
                          placeholder="13:00"
                        />
                      </div>
                    </div>
                  </div>

                  <p className="mt-2.5 text-[11px] text-axioma-700">
                    ✓ Receso de refrigerio (13:00 - 14:00 L-V) y domingos cerrados protegidos automáticamente por las reglas del centro.
                  </p>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button type="button" disabled={procesando} onClick={() => setMostrarModalPsicologo(false)} className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={procesando} className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {procesando ? 'Procesando...' : 'Guardar psicólogo'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4A-EDIT: EDITAR PERFIL Y HORARIOS DE PSICÓLOGO (HU-07) */}
      {/* ========================================================================= */}
      {mostrarModalEditarPsicologo && psicologoSeleccionadoParaEditar && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-xl max-h-[92vh] overflow-y-auto`} role="dialog" aria-modal="true">
              <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Editar perfil y horario del psicólogo
              </h3>
              <p className="mt-1 text-sm text-axiomaText-soft">
                Actualiza la disponibilidad de atención y los datos profesionales del terapeuta.
              </p>

              <form onSubmit={handleActualizarPsicologo} className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Nombres</label>
                    <input
                      type="text"
                      required
                      value={formEditarPsicologo.nombres}
                      onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, nombres: e.target.value })}
                      className={input}
                    />
                  </div>
                  <div>
                    <label className={label}>Apellidos</label>
                    <input
                      type="text"
                      required
                      value={formEditarPsicologo.apellidos}
                      onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, apellidos: e.target.value })}
                      className={input}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Teléfono (9 dígitos)</label>
                    <input
                      type="tel"
                      maxLength={9}
                      value={formEditarPsicologo.telefono}
                      onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, telefono: e.target.value })}
                      className={input}
                    />
                  </div>
                  <div>
                    <label className={label}>N° Colegiatura</label>
                    <input
                      type="text"
                      required
                      value={formEditarPsicologo.numeroColegiatura}
                      onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, numeroColegiatura: e.target.value })}
                      className={input}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={label}>Especialidad</label>
                    <select
                      required
                      value={formEditarPsicologo.especialidad}
                      onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, especialidad: e.target.value })}
                      className={input}
                    >
                      {ESPECIALIDADES_CLINICAS.map((esp) => (
                        <option key={esp} value={esp}>
                          {esp}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={label}>Tarifa por sesión (S/.)</label>
                    <input
                      type="number"
                      value={formEditarPsicologo.tarifaPorSesion}
                      onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, tarifaPorSesion: Number(e.target.value) })}
                      className={input}
                    />
                  </div>
                </div>

                <div className="rounded-card-sm border border-axioma-200 bg-axioma-50 p-4 space-y-3">
                  <div>
                    <h4 className="text-sm font-semibold text-axiomaText-ink">Días y Horarios de Atención (HU-07)</h4>
                    <p className="mt-0.5 text-xs text-axiomaText-soft">
                      Selecciona los días activos y el rango horario. El sistema verificará automáticamente que no existan conflictos con citas futuras programadas.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'] as const).map((dia) => {
                      const activo = formEditarPsicologo.diasAtencion.includes(dia);
                      return (
                        <button
                          key={dia}
                          type="button"
                          onClick={() => toggleDiaEditarPsicologo(dia)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                            activo
                              ? 'border-axioma-600 bg-axioma-600 text-white'
                              : 'border-axioma-200 bg-white text-axiomaText-soft hover:bg-axioma-100'
                          }`}
                        >
                          {dia.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-axiomaText-ink">Lunes a Viernes</label>
                      <div className="mt-1 flex items-center gap-1.5 text-xs">
                        <input
                          type="text"
                          value={formEditarPsicologo.horaInicioLV}
                          onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, horaInicioLV: e.target.value })}
                          className="w-16 rounded border border-axioma-200 bg-white px-2 py-1 text-center font-medium"
                          placeholder="09:00"
                        />
                        <span className="text-axiomaText-soft">a</span>
                        <input
                          type="text"
                          value={formEditarPsicologo.horaFinLV}
                          onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, horaFinLV: e.target.value })}
                          className="w-16 rounded border border-axioma-200 bg-white px-2 py-1 text-center font-medium"
                          placeholder="18:00"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-axiomaText-ink">Sábados</label>
                      <div className="mt-1 flex items-center gap-1.5 text-xs">
                        <input
                          type="text"
                          value={formEditarPsicologo.horaInicioSabado}
                          onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, horaInicioSabado: e.target.value })}
                          className="w-16 rounded border border-axioma-200 bg-white px-2 py-1 text-center font-medium"
                          placeholder="09:00"
                        />
                        <span className="text-axiomaText-soft">a</span>
                        <input
                          type="text"
                          value={formEditarPsicologo.horaFinSabado}
                          onChange={(e) => setFormEditarPsicologo({ ...formEditarPsicologo, horaFinSabado: e.target.value })}
                          className="w-16 rounded border border-axioma-200 bg-white px-2 py-1 text-center font-medium"
                          placeholder="13:00"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={procesando}
                    onClick={() => setMostrarModalEditarPsicologo(false)}
                    className={`${btnSecondary} ${tamMd} disabled:opacity-50`}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={procesando}
                    className={`${btnPrimary} ${tamMd} disabled:opacity-50`}
                  >
                    {procesando ? 'Guardando...' : 'Actualizar horario'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4B: NUEVO PACIENTE */}
      {/* ========================================================================= */}
      {mostrarModalNuevoPaciente && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-lg`} role="dialog" aria-modal="true">
              <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Registrar nuevo paciente
              </h3>
              <p className="mt-1 text-sm text-axiomaText-soft">
                Ingresa los datos personales y de contacto del paciente.
              </p>

              <form onSubmit={handleCrearPaciente} className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>DNI (8 dígitos)</label>
                    <input
                      type="text"
                      required
                      maxLength={8}
                      pattern="[0-9]{8}"
                      inputMode="numeric"
                      placeholder="74839201"
                      value={formNuevoPaciente.dni}
                      onChange={(e) => setFormNuevoPaciente({ ...formNuevoPaciente, dni: e.target.value })}
                      className={input}
                    />
                    {formNuevoPaciente.dni.length > 0 && !/^[0-9]{8}$/.test(formNuevoPaciente.dni) && (
                      <p className="mt-1 text-xs font-medium text-red-600">El DNI debe tener 8 dígitos numéricos</p>
                    )}
                  </div>
                  <div>
                    <label className={label}>Teléfono (9 dígitos)</label>
                    <input
                      type="tel"
                      required
                      maxLength={9}
                      pattern="[0-9]{9}"
                      inputMode="numeric"
                      placeholder="987654321"
                      value={formNuevoPaciente.telefono}
                      onChange={(e) => setFormNuevoPaciente({ ...formNuevoPaciente, telefono: e.target.value })}
                      className={input}
                    />
                    {formNuevoPaciente.telefono.length > 0 && !/^[0-9]{9}$/.test(formNuevoPaciente.telefono) && (
                      <p className="mt-1 text-xs font-medium text-red-600">El teléfono debe tener 9 dígitos</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Nombres</label>
                    <input
                      type="text"
                      required
                      value={formNuevoPaciente.nombres}
                      onChange={(e) => setFormNuevoPaciente({ ...formNuevoPaciente, nombres: e.target.value })}
                      className={input}
                    />
                  </div>
                  <div>
                    <label className={label}>Apellidos</label>
                    <input
                      type="text"
                      required
                      value={formNuevoPaciente.apellidos}
                      onChange={(e) => setFormNuevoPaciente({ ...formNuevoPaciente, apellidos: e.target.value })}
                      className={input}
                    />
                  </div>
                </div>

                <div>
                  <label className={label}>Correo electrónico</label>
                  <input
                    type="email"
                    required
                    placeholder="paciente@correo.com"
                    value={formNuevoPaciente.correo}
                    onChange={(e) => setFormNuevoPaciente({ ...formNuevoPaciente, correo: e.target.value })}
                    className={input}
                  />
                </div>

                <div>
                  <label className={label}>Dirección</label>
                  <input
                    type="text"
                    value={formNuevoPaciente.direccion}
                    onChange={(e) => setFormNuevoPaciente({ ...formNuevoPaciente, direccion: e.target.value })}
                    className={input}
                  />
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button type="button" disabled={procesando} onClick={() => setMostrarModalNuevoPaciente(false)} className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={procesando} className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {procesando ? 'Procesando...' : 'Guardar paciente'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: MODIFICAR DATOS DEL PACIENTE (HU-06) */}
      {/* ========================================================================= */}
      {mostrarModalEditarPaciente && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-lg`} role="dialog" aria-modal="true">
              <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Modificar datos del paciente
              </h3>
              <p className="mt-1 text-sm text-axiomaText-soft">
                Actualizar información de contacto y datos personales.
              </p>

              <form onSubmit={handleActualizarPaciente} className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>DNI</label>
                    <input
                      type="text"
                      required
                      maxLength={8}
                      pattern="[0-9]{8}"
                      inputMode="numeric"
                      value={formEditarPaciente.dni}
                      onChange={(e) => setFormEditarPaciente({ ...formEditarPaciente, dni: e.target.value })}
                      className={input}
                    />
                    {formEditarPaciente.dni.length > 0 && !/^[0-9]{8}$/.test(formEditarPaciente.dni) && (
                      <p className="mt-1 text-xs font-medium text-red-600">El DNI debe tener 8 dígitos numéricos</p>
                    )}
                  </div>
                  <div>
                    <label className={label}>Teléfono</label>
                    <input
                      type="tel"
                      maxLength={9}
                      pattern="[0-9]{9}"
                      inputMode="numeric"
                      value={formEditarPaciente.telefono}
                      onChange={(e) => setFormEditarPaciente({ ...formEditarPaciente, telefono: e.target.value })}
                      className={input}
                    />
                    {formEditarPaciente.telefono.length > 0 && !/^[0-9]{9}$/.test(formEditarPaciente.telefono) && (
                      <p className="mt-1 text-xs font-medium text-red-600">El teléfono debe tener 9 dígitos</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Nombres</label>
                    <input
                      type="text"
                      required
                      value={formEditarPaciente.nombres}
                      onChange={(e) => setFormEditarPaciente({ ...formEditarPaciente, nombres: e.target.value })}
                      className={input}
                    />
                  </div>
                  <div>
                    <label className={label}>Apellidos</label>
                    <input
                      type="text"
                      required
                      value={formEditarPaciente.apellidos}
                      onChange={(e) => setFormEditarPaciente({ ...formEditarPaciente, apellidos: e.target.value })}
                      className={input}
                    />
                  </div>
                </div>

                <div>
                  <label className={label}>Dirección</label>
                  <input
                    type="text"
                    value={formEditarPaciente.direccion}
                    onChange={(e) => setFormEditarPaciente({ ...formEditarPaciente, direccion: e.target.value })}
                    className={input}
                  />
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button type="button" disabled={procesando} onClick={() => setMostrarModalEditarPaciente(false)} className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={procesando} className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {procesando ? 'Procesando...' : 'Actualizar paciente'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 6: ASIGNAR PAQUETE A PACIENTE (HU-09) */}
      {/* ========================================================================= */}
      {mostrarModalAsignarPaquete && pacienteSeleccionadoParaPaquete && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-lg`} role="dialog" aria-modal="true">
              <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Asignar paquete terapéutico
              </h3>
              <p className="mt-1 text-sm text-axiomaText-soft">
                Paciente: <span className="font-semibold text-axiomaText-ink">{pacienteSeleccionadoParaPaquete.nombres} {pacienteSeleccionadoParaPaquete.apellidos}</span>
              </p>

              <form onSubmit={handleAsignarPaquete} className="mt-5 space-y-4">
                <div>
                  <label className={label}>Seleccionar paquete</label>
                  <select
                    required
                    value={formAsignarPaquete.paqueteId}
                    onChange={(e) => {
                      const id = e.target.value;
                      const sel = catalogoPaquetes.find((p) => p.id === id);
                      setFormAsignarPaquete({
                        ...formAsignarPaquete,
                        paqueteId: id,
                        precioPagado: sel ? Number(sel.precio) : 0,
                      });
                    }}
                    className={input}
                  >
                    <option value="">Seleccione paquete del catálogo...</option>
                    {catalogoPaquetes.map((p) => (
                      <option key={p.id} value={p.id}>{p.nombre} ({p.cantidadSesiones} sesiones - S/. {p.precio})</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Monto pagado (S/.)</label>
                    <input
                      type="number"
                      required
                      value={formAsignarPaquete.precioPagado}
                      onChange={(e) => setFormAsignarPaquete({ ...formAsignarPaquete, precioPagado: Number(e.target.value) })}
                      className={input}
                    />
                  </div>
                  <div>
                    <label className={label}>Método de pago</label>
                    <select
                      value={formAsignarPaquete.metodoPago}
                      onChange={(e) => setFormAsignarPaquete({ ...formAsignarPaquete, metodoPago: e.target.value })}
                      className={input}
                    >
                      <option value="Yape / Plin">Yape / Plin</option>
                      <option value="Transferencia BCP/BBVA">Transferencia BCP/BBVA</option>
                      <option value="Efectivo en recepción">Efectivo en recepción</option>
                      <option value="Tarjeta débito/crédito">Tarjeta débito/crédito</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button type="button" disabled={procesando} onClick={() => setMostrarModalAsignarPaquete(false)} className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={procesando} className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {procesando ? 'Procesando...' : 'Asignar paquete'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 7: CREAR PAQUETE TERAPÉUTICO (HU-08) */}
      {/* ========================================================================= */}
      {mostrarModalCrearPaquete && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-lg`} role="dialog" aria-modal="true">
              <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                Crear nuevo paquete terapéutico
              </h3>
              <p className="mt-1 text-sm text-axiomaText-soft">
                Define el número de sesiones, tarifa especial y vigencia en días.
              </p>

              <form onSubmit={handleCrearPaquete} className="mt-5 space-y-4">
                <div>
                  <label className={label}>Nombre del paquete</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Plan Bienestar Integral (6 Sesiones)"
                    value={formCrearPaquete.nombre}
                    onChange={(e) => setFormCrearPaquete({ ...formCrearPaquete, nombre: e.target.value })}
                    className={input}
                  />
                </div>

                <div>
                  <label className={label}>Descripción breve</label>
                  <input
                    type="text"
                    placeholder="Ej. Dirigido a intervención continua de manejo de estrés y ansiedad"
                    value={formCrearPaquete.descripcion}
                    onChange={(e) => setFormCrearPaquete({ ...formCrearPaquete, descripcion: e.target.value })}
                    className={input}
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className={label}>Sesiones</label>
                    <input
                      type="number"
                      required
                      value={formCrearPaquete.cantidadSesiones}
                      onChange={(e) => setFormCrearPaquete({ ...formCrearPaquete, cantidadSesiones: Number(e.target.value) })}
                      className={`${input} ${sesionesPaqueteInvalido ? 'border-red-400 focus:border-red-500' : ''}`}
                    />
                    {sesionesPaqueteInvalido && (
                      <p className="mt-1 text-xs font-medium text-red-600">Mínimo 1 sesión (mayor a 0)</p>
                    )}
                  </div>
                  <div>
                    <label className={label}>Precio (S/.)</label>
                    <input
                      type="number"
                      required
                      value={formCrearPaquete.precio}
                      onChange={(e) => setFormCrearPaquete({ ...formCrearPaquete, precio: Number(e.target.value) })}
                      className={`${input} ${precioPaqueteInvalido ? 'border-red-400 focus:border-red-500' : ''}`}
                    />
                    {precioPaqueteInvalido && (
                      <p className="mt-1 text-xs font-medium text-red-600">El precio debe ser mayor a S/ 0</p>
                    )}
                  </div>
                  <div>
                    <label className={label}>Vigencia (días)</label>
                    <input
                      type="number"
                      required
                      value={formCrearPaquete.vigenciaDias}
                      onChange={(e) => setFormCrearPaquete({ ...formCrearPaquete, vigenciaDias: Number(e.target.value) })}
                      className={`${input} ${vigenciaPaqueteInvalida ? 'border-red-400 focus:border-red-500' : ''}`}
                    />
                    {vigenciaPaqueteInvalida && (
                      <p className="mt-1 text-xs font-medium text-red-600">Mínimo 1 día de vigencia</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button type="button" disabled={procesando} onClick={() => setMostrarModalCrearPaquete(false)} className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={procesando} className={`${btnPrimary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {procesando ? 'Procesando...' : 'Guardar paquete'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: REGISTRAR PAGO DE PAQUETE (HU-09 / FLUJO FINANCIERO) */}
      {/* ========================================================================= */}
      {mostrarModalPago && paqueteSeleccionadoParaPago && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-lg`} role="dialog" aria-modal="true">
              <div className="flex items-center gap-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                    Registrar Pago de Paquete
                  </h3>
                  <p className="text-xs text-axiomaText-soft">
                    Paciente: <span className="font-semibold text-axiomaText-ink">{pacienteSeleccionadoParaPago?.nombres} {pacienteSeleccionadoParaPago?.apellidos}</span>
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 text-sm">
                <div className="flex justify-between items-center text-axiomaText-ink font-medium">
                  <span>Paquete: {paqueteSeleccionadoParaPago?.paquete?.nombre || 'Paquete'}</span>
                  <span className="text-emerald-700 font-semibold">{paqueteSeleccionadoParaPago?.paquete?.cantidadSesiones} sesiones</span>
                </div>
                <p className="text-xs text-axiomaText-muted mt-1">
                  Al confirmar el pago, el paquete pasará de <span className="font-semibold text-amber-700">PENDIENTE DE PAGO</span> a <span className="font-semibold text-emerald-700">ACTIVO</span> y las sesiones se cargarán al Kardex para su consumo.
                </p>
              </div>

              <form onSubmit={handleRegistrarPago} className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={label}>Monto a cobrar (S/.)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      required
                      value={formPago.monto}
                      onChange={(e) => setFormPago({ ...formPago, monto: Number(e.target.value) })}
                      className={input}
                    />
                  </div>
                  <div>
                    <label className={label}>Método de pago</label>
                    <select
                      value={formPago.metodoPago}
                      onChange={(e) => setFormPago({ ...formPago, metodoPago: e.target.value })}
                      className={input}
                    >
                      <option value="Efectivo en recepción">Efectivo en recepción</option>
                      <option value="Yape / Plin">Yape / Plin</option>
                      <option value="Transferencia BCP/BBVA">Transferencia BCP/BBVA</option>
                      <option value="Tarjeta débito/crédito">Tarjeta débito/crédito</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className={label}>Notas / Nro. Operación (opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej. Op. 128492 / Recibo N° 045"
                    value={formPago.notas}
                    onChange={(e) => setFormPago({ ...formPago, notas: e.target.value })}
                    className={input}
                  />
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setMostrarModalPago(false)}
                    disabled={guardandoPago}
                    className={`${btnSecondary} ${tamMd}`}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoPago}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
                  >
                    {guardandoPago ? 'Procesando...' : 'Confirmar Pago y Activar'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: REGISTRAR PAGO DE CITA INDIVIDUAL O EVALUACIÓN (HU-29, RN-01) */}
      {/* ========================================================================= */}
      {mostrarModalPagoCita && citaSeleccionadaParaPago && (
        <div className={modalOverlay}>
          <div className={modalWrap}>
            <div className={`${modalCard} max-w-lg`} role="dialog" aria-modal="true">
              <div className="flex items-center gap-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-2xl font-medium tracking-heading text-axiomaText-ink">
                    Registrar Pago de Consulta Individual
                  </h3>
                  <p className="text-xs text-axiomaText-soft">
                    Paciente: <span className="font-semibold text-axiomaText-ink">{citaSeleccionadaParaPago?.paciente?.nombres} {citaSeleccionadaParaPago?.paciente?.apellidos}</span>
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 text-sm">
                <div className="flex justify-between items-center text-axiomaText-ink font-medium">
                  <span>
                    Concepto: {citaSeleccionadaParaPago.tipoCita === 'EVALUACION' ? 'Sesión de Evaluación Inicial (RN-01)' : 'Sesión de Terapia Individual (RN-10)'}
                  </span>
                  <span className="text-emerald-700 font-semibold">
                    S/. {citaSeleccionadaParaPago.tipoCita === 'EVALUACION' ? '80.00' : '70.00'}
                  </span>
                </div>
                <p className="text-xs text-axiomaText-muted mt-1">
                  El monto oficial es determinado automáticamente por el sistema según el concepto clínico y queda registrado en auditoría.
                </p>
              </div>

              <form onSubmit={handleRegistrarPagoCita} className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="tarifaOficialCitaPanel" className={label}>Tarifa oficial (S/.)</label>
                    <input
                      id="tarifaOficialCitaPanel"
                      type="text"
                      readOnly
                      value={`S/. ${citaSeleccionadaParaPago.tipoCita === 'EVALUACION' ? '80.00' : '70.00'}`}
                      className={`${input} bg-slate-50 font-semibold text-axiomaText-ink cursor-not-allowed`}
                    />
                  </div>
                  <div>
                    <label htmlFor="metodoPagoCitaPanel" className={label}>Método de pago</label>
                    <select
                      id="metodoPagoCitaPanel"
                      value={formPago.metodoPago}
                      onChange={(e) => setFormPago({ ...formPago, metodoPago: e.target.value })}
                      className={input}
                    >
                      <option value="Efectivo en recepción">Efectivo en recepción</option>
                      <option value="Yape / Plin">Yape / Plin</option>
                      <option value="Transferencia BCP/BBVA">Transferencia BCP/BBVA</option>
                      <option value="Tarjeta débito/crédito">Tarjeta débito/crédito</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="notasPagoCitaPanel" className={label}>Notas / Nro. Operación (opcional)</label>
                  <input
                    id="notasPagoCitaPanel"
                    type="text"
                    placeholder="Ej. Op. 128492 / Boleta N° 045"
                    value={formPago.notas}
                    onChange={(e) => setFormPago({ ...formPago, notas: e.target.value })}
                    className={input}
                  />
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-axioma-100 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMostrarModalPagoCita(false);
                      setCitaSeleccionadaParaPago(null);
                    }}
                    disabled={guardandoPago}
                    className={`${btnSecondary} ${tamMd}`}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={guardandoPago}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
                  >
                    {guardandoPago ? 'Procesando...' : 'Confirmar Pago de Cita'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <ModalConfirmacionAxioma
        abierto={Boolean(modalConfirmacion)}
        titulo={
          modalConfirmacion?.tipo === 'REVERTIR'
            ? 'Revertir cita administrativamente'
            : 'Confirmar asistencia a sesión'
        }
        descripcion={
          modalConfirmacion?.tipo === 'REVERTIR'
            ? 'Se reintegrará 1 sesión consumida al paquete del paciente y la cita volverá a estado PROGRAMADA.'
            : 'Se registrará la asistencia del paciente y, si es terapia con paquete, se descontará 1 sesión.'
        }
        detalleContexto={
          modalConfirmacion?.cita
            ? `Paciente: ${modalConfirmacion.cita.paciente?.nombres || ''} ${modalConfirmacion.cita.paciente?.apellidos || ''} (${fechaCorta(modalConfirmacion.cita.fechaHoraInicio)} • ${horaCorta(modalConfirmacion.cita.fechaHoraInicio)})`
            : undefined
        }
        variante={modalConfirmacion?.tipo === 'REVERTIR' ? 'revertir' : 'primario'}
        textoConfirmar={modalConfirmacion?.tipo === 'REVERTIR' ? 'Revertir cita' : 'Confirmar asistencia'}
        procesando={procesando}
        onConfirmar={ejecutarConfirmacionModal}
        onCerrar={() => setModalConfirmacion(null)}
      />
    </div>
  );
}
