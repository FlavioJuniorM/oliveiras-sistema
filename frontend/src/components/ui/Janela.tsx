import { ReactNode, useEffect } from "react";

/**
 * Janela padrão do sistema: cabeçalho escuro com o título, corpo claro.
 * No celular abre de baixo para cima; no computador, centralizada. Fecha com Esc ou tocando fora.
 */
export function Janela({ titulo, subtitulo, rotulo, onFechar, children, largura = "max-w-lg" }: {
  titulo: string;
  subtitulo?: string;
  rotulo?: string;
  onFechar: () => void;
  children: ReactNode;
  largura?: string;
}) {
  useEffect(() => {
    const fechar = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [onFechar]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:px-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label={titulo} className={`max-h-[94vh] w-full ${largura} overflow-y-auto rounded-t-card bg-surface shadow-2xl sm:rounded-card`} onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-start gap-3 bg-ink px-5 py-4 text-white sm:px-6">
          <div className="min-w-0 flex-1">
            {rotulo && <p className="text-[11px] font-semibold uppercase tracking-widest text-white/60">{rotulo}</p>}
            <p className="font-display text-2xl uppercase leading-tight">{titulo}</p>
            {subtitulo && <p className="mt-0.5 truncate text-sm text-white/70">{subtitulo}</p>}
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="h-10 w-10 shrink-0 rounded-lg text-2xl text-white/70 hover:bg-white/10">×</button>
        </div>
        <div className="px-5 pb-5 pt-1 sm:px-6 sm:pb-6">{children}</div>
      </div>
    </div>
  );
}
