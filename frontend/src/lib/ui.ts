/**
 * Sistema de diseño de Axioma: una sola fuente de verdad para clases repetidas.
 * Tailwind escanea ./src/**, así que las clases escritas aquí sí se generan.
 *
 * Radios:  rounded-button (botones) · rounded-card (bloques) ·
 *          rounded-card-sm (inputs y cards internas) · rounded-tag (pastillas)
 */

export const contenedor = 'mx-auto w-full max-w-[1280px] px-6 lg:px-12';

/* ── Foco visible (accesibilidad por teclado) ─────────────────── */
export const foco =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-axioma-600 focus-visible:ring-offset-2';
// Para elementos sobre fondo burdeos
export const focoClaro =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-axioma-900';

/* ── Botones: primary > secondary > onDark > ghost (con feedback táctil emil-design-eng) ── */
const btnLayout =
    'inline-flex items-center justify-center gap-2 rounded-button font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.97] disabled:active:scale-100';

export const btnPrimary = `${btnLayout} ${foco} bg-axioma-600 text-white shadow-subtle hover:bg-axioma-700 active:bg-axioma-800 disabled:cursor-not-allowed disabled:bg-axioma-200 disabled:text-axioma-400 disabled:shadow-none`;

export const btnSecondary = `${btnLayout} ${foco} border border-axioma-700 bg-transparent text-axioma-700 hover:bg-axioma-700 hover:text-white disabled:cursor-not-allowed disabled:border-axioma-200 disabled:text-axioma-300 disabled:hover:bg-transparent`;

export const btnOnDark = `${btnLayout} ${focoClaro} bg-white text-axioma-900 hover:bg-axioma-100 disabled:cursor-not-allowed disabled:opacity-60`;

export const btnGhost = `${btnLayout} ${foco} text-axiomaText-soft hover:bg-axioma-100 hover:text-axioma-700`;

export const btnIcono = `inline-flex h-10 w-10 items-center justify-center rounded-full border border-axioma-300 bg-white text-axioma-700 transition-[background-color,border-color,color,transform] duration-150 ease-out hover:bg-axioma-100 active:scale-[0.96] disabled:active:scale-100 ${foco}`;

export const tamSm = 'px-4 py-2 text-sm';
export const tamMd = 'px-6 py-3 text-sm';
export const tamLg = 'px-7 py-3.5 text-base';

/* ── Formularios ─────────────────────────────────────────────── */
export const label = 'mb-1.5 block text-sm font-medium text-axiomaText-ink';

// text-base en móvil evita el zoom automático de iOS al enfocar un campo
const inputBase =
    'w-full rounded-card-sm border border-axioma-200 bg-axioma-50/60 py-3 text-base text-axiomaText-ink placeholder:text-axiomaText-muted transition-[border-color,background-color,box-shadow] duration-150 ease-out focus:border-axioma-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-axioma-600/25 sm:text-sm';
export const input = `${inputBase} px-4`;
export const inputIcono = `${inputBase} pl-11 pr-4`;

/* ── Superficies ─────────────────────────────────────────────── */
export const card = 'rounded-card border border-axioma-200/70 bg-white shadow-card';

/* ── Modales ─────────────────────────────────────────────────── */
export const modalOverlay =
    'fixed inset-0 z-50 overflow-y-auto bg-axioma-950/60 backdrop-blur-sm';
export const modalWrap = 'flex min-h-full items-center justify-center p-4';
export const modalCard =
    'w-full origin-center animate-fade-in rounded-card border border-axioma-200 bg-white p-6 shadow-panel motion-reduce:animate-none sm:p-8';

/* ── Tablas ──────────────────────────────────────────────────── */
export const thClase = 'px-5 py-3.5 text-xs font-semibold text-axiomaText-soft';
export const tdClase = 'px-5 py-4 align-middle';

/* ── Pastillas de estado (semánticas: éxito / aviso / error / neutro) ── */
export const pastilla = 'inline-flex whitespace-nowrap rounded-tag px-3 py-1 text-xs font-semibold';

export function claseEstadoCita(estado?: string) {
    if (estado === 'ATENDIDA') return 'bg-emerald-100 text-emerald-800';
    if (estado === 'CONFIRMADA') return 'bg-teal-100 text-teal-800 ring-1 ring-teal-300';
    if (estado === 'CANCELADA' || estado === 'NO_ASISTIO') return 'bg-red-100 text-red-800';
    return 'bg-heather text-axiomaText-ink'; // PROGRAMADA y otros
}

export function claseRiesgo(nivel?: string) {
    if (nivel === 'ALTO') return 'bg-red-100 text-red-800';
    if (nivel === 'MEDIO') return 'bg-amber-100 text-amber-800';
    return 'bg-emerald-100 text-emerald-800'; // BAJO
}

/* ── Formato de fechas (es-PE) ───────────────────────────────── */
export const fechaCorta = (iso: string) =>
    new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });

export const horaCorta = (iso: string) =>
    new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

/** Obtiene la fecha YYYY-MM-DD en la zona horaria local del navegador */
export const fechaYmdLocal = (isoOFecha: string | Date) => {
    const d = new Date(isoOFecha);
    const anio = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
};

/** Obtiene la hora HH:mm en la zona horaria local del navegador */
export const horaHmLocal = (isoOFecha: string | Date) => {
    const d = new Date(isoOFecha);
    const hora = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${hora}:${min}`;
};

const DIAS_SEMANA_MAP: Record<number, string> = {
    0: 'DOMINGO',
    1: 'LUNES',
    2: 'MARTES',
    3: 'MIERCOLES',
    4: 'JUEVES',
    5: 'VIERNES',
    6: 'SABADO',
};

/**
 * Genera los bloques horarios de 50 minutos respetando:
 * 1. Horario del centro (Lun-Vie 09:00-18:00 con refrigerio 13:00-14:00, Sáb 09:00-13:00, Dom cerrado).
 * 2. Disponibilidad real configurada del psicólogo para ese día de la semana (RN-12), si se proporciona el psicólogo.
 */
export const generarHorariosPorPsicologo = (fechaStr: string, psicologo?: any) => {
    if (!fechaStr) return [];
    const fecha = new Date(fechaStr + 'T00:00:00');
    const dia = fecha.getDay(); // 0 = Domingo, 6 = Sábado
    if (dia === 0) return []; // Domingos descanso

    let horaInicio = 9;
    let horaFin = dia === 6 ? 13 : 18;

    if (psicologo && Array.isArray(psicologo.disponibilidades) && psicologo.disponibilidades.length > 0) {
        const diaNombre = DIAS_SEMANA_MAP[dia];
        const disp = psicologo.disponibilidades.find(
            (d: any) => d.diaSemana === diaNombre && d.estaActivo !== false,
        );
        if (!disp) {
            return [];
        }
        const iniPsi = parseInt(String(disp.horaInicio || '09:00').split(':')[0], 10);
        const finPsi = parseInt(String(disp.horaFin || (dia === 6 ? '13:00' : '18:00')).split(':')[0], 10);
        if (!isNaN(iniPsi)) horaInicio = Math.max(horaInicio, iniPsi);
        if (!isNaN(finPsi)) horaFin = Math.min(horaFin, finPsi);
    }

    const horarios: { inicio: string; fin: string; etiqueta: string }[] = [];
    for (let h = horaInicio; h < horaFin; h++) {
        if (dia !== 6 && h === 13) continue; // Refrigerio Lun-Vie 13:00 - 14:00
        const hStr = h.toString().padStart(2, '0');
        const h12 = (h % 12 === 0 ? 12 : h % 12).toString().padStart(2, '0');
        horarios.push({
            inicio: `${hStr}:00`,
            fin: `${hStr}:50`,
            etiqueta: `${h12}:00 - ${h12}:50 ${h < 12 ? 'AM' : 'PM'}`,
        });
    }
    return horarios;
};
