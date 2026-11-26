'use client';

import { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, XCircle, X } from 'lucide-react';
import {
  btnPrimary, btnSecondary, tamMd, label, input, modalOverlay, modalWrap, modalCard, foco,
} from '@/lib/ui';

export type VarianteConfirmacion = 'primario' | 'peligro' | 'advertencia' | 'revertir';

export interface ModalConfirmacionProps {
  abierto: boolean;
  titulo: string;
  descripcion: string;
  detalleContexto?: string;
  variante?: VarianteConfirmacion;
  textoConfirmar?: string;
  textoCancelar?: string;
  procesando?: boolean;
  requiereMotivo?: boolean;
  valorMotivo?: string;
  onCambiarMotivo?: (valor: string) => void;
  etiquetaMotivo?: string;
  placeholderMotivo?: string;
  motivoObligatorio?: boolean;
  onConfirmar: () => void;
  onCerrar: () => void;
}

export function ModalConfirmacionAxioma({
  abierto,
  titulo,
  descripcion,
  detalleContexto,
  variante = 'primario',
  textoConfirmar = 'Confirmar',
  textoCancelar = 'Cancelar',
  procesando = false,
  requiereMotivo = false,
  valorMotivo = '',
  onCambiarMotivo,
  etiquetaMotivo = 'Motivo',
  placeholderMotivo = 'Ingresa el motivo...',
  motivoObligatorio = false,
  onConfirmar,
  onCerrar,
}: ModalConfirmacionProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const btnConfirmarRef = useRef<HTMLButtonElement>(null);
  const elementoPrevioRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!abierto) return;
    elementoPrevioRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      if (requiereMotivo && inputRef.current) {
        inputRef.current.focus();
      } else if (btnConfirmarRef.current) {
        btnConfirmarRef.current.focus();
      }
    }, 30);

    const alPresionarTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !procesando) {
        e.stopPropagation();
        onCerrar();
      }
    };

    document.addEventListener('keydown', alPresionarTecla);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', alPresionarTecla);
      if (elementoPrevioRef.current && typeof elementoPrevioRef.current.focus === 'function') {
        elementoPrevioRef.current.focus();
      }
    };
  }, [abierto, requiereMotivo, procesando, onCerrar]);

  if (!abierto) return null;

  const configVariante = {
    primario: {
      Icono: CheckCircle2,
      cajaIcono: 'bg-axioma-100 text-axioma-700 ring-1 ring-axioma-200',
      boton: `${btnPrimary} ${tamMd}`,
    },
    advertencia: {
      Icono: AlertTriangle,
      cajaIcono: 'bg-amber-100 text-amber-800 ring-1 ring-amber-300',
      boton: `inline-flex items-center justify-center gap-2 rounded-button bg-amber-600 px-6 py-3 text-sm font-semibold text-white shadow-subtle transition-[background-color,transform] duration-150 ease-out hover:bg-amber-700 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${foco}`,
    },
    peligro: {
      Icono: XCircle,
      cajaIcono: 'bg-rose-100 text-rose-700 ring-1 ring-rose-200',
      boton: `inline-flex items-center justify-center gap-2 rounded-button bg-rose-600 px-6 py-3 text-sm font-semibold text-white shadow-subtle transition-[background-color,transform] duration-150 ease-out hover:bg-rose-700 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${foco}`,
    },
    revertir: {
      Icono: RotateCcw,
      cajaIcono: 'bg-purple-100 text-purple-700 ring-1 ring-purple-200',
      boton: `inline-flex items-center justify-center gap-2 rounded-button bg-purple-600 px-6 py-3 text-sm font-semibold text-white shadow-subtle transition-[background-color,transform] duration-150 ease-out hover:bg-purple-700 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${foco}`,
    },
  }[variante];

  const Icono = configVariante.Icono;
  const puedeCerrarPorFondo = !procesando && (!requiereMotivo || !valorMotivo.trim());

  const manejarSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (procesando) return;
    if (requiereMotivo && motivoObligatorio && !valorMotivo.trim()) return;
    onConfirmar();
  };

  return (
    <div
      className={modalOverlay}
      onClick={(e) => {
        if (e.target === e.currentTarget && puedeCerrarPorFondo) {
          onCerrar();
        }
      }}
    >
      <div className={modalWrap}>
        <div
          className={`${modalCard} max-w-md`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-confirmacion-titulo"
          aria-describedby="modal-confirmacion-desc"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${configVariante.cajaIcono}`}>
                <Icono className="h-5 w-5" />
              </span>
              <h3
                id="modal-confirmacion-titulo"
                className="font-display text-xl font-medium tracking-heading text-axiomaText-ink"
              >
                {titulo}
              </h3>
            </div>
            <button
              type="button"
              disabled={procesando}
              onClick={onCerrar}
              aria-label="Cerrar ventana de confirmación"
              className={`rounded-full p-1.5 text-axiomaText-soft transition-colors hover:bg-axioma-100 hover:text-axiomaText-ink disabled:opacity-50 ${foco}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p id="modal-confirmacion-desc" className="mt-3 text-sm leading-relaxed text-axiomaText-soft">
            {descripcion}
          </p>

          {detalleContexto && (
            <div className="mt-3 rounded-card-sm border border-axioma-200/80 bg-axioma-50/70 p-3 text-xs font-medium text-axiomaText-ink">
              {detalleContexto}
            </div>
          )}

          <form onSubmit={manejarSubmit} className="mt-4 space-y-4">
            {requiereMotivo && (
              <div>
                <label htmlFor="modal-confirmacion-motivo" className={label}>
                  {etiquetaMotivo}
                </label>
                <input
                  ref={inputRef}
                  id="modal-confirmacion-motivo"
                  type="text"
                  required={motivoObligatorio}
                  disabled={procesando}
                  value={valorMotivo}
                  onChange={(e) => onCambiarMotivo?.(e.target.value)}
                  placeholder={placeholderMotivo}
                  className={input}
                />
              </div>
            )}

            <div className="flex flex-col-reverse gap-2.5 border-t border-axioma-100 pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={procesando}
                onClick={onCerrar}
                className={`${btnSecondary} ${tamMd} disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {textoCancelar}
              </button>
              <button
                ref={btnConfirmarRef}
                type="submit"
                disabled={procesando || (requiereMotivo && motivoObligatorio && !valorMotivo.trim())}
                className={configVariante.boton}
              >
                {procesando ? 'Procesando...' : textoConfirmar}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
