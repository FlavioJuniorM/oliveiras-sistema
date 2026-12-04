/**
 * Tema de Natal da tela Sobre: luzinhas piscando no topo, neve caindo e o Papai Noel acenando.
 * Fica por cima das telas sem atrapalhar os QR Codes (não recebe cliques).
 * Liga sozinho de 1º de dezembro a 6 de janeiro; ?natal=1 força ligar e ?natal=0 desliga.
 */

export function natalAtivo(agora: Date) {
  const forcado = new URLSearchParams(window.location.search).get("natal");
  if (forcado === "1") return true;
  if (forcado === "0") return false;
  const mes = agora.getMonth();
  return mes === 11 || (mes === 0 && agora.getDate() <= 6);
}

const CORES = ["#ff3b3b", "#2ecc71", "#ffd34d", "#4fc3ff", "#ff7ad9"];
const LAMPADAS = 30;
const FLOCOS = 50;

// Valores fixos (não mudam a cada segundo do relógio)
const flocos = Array.from({ length: FLOCOS }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return { left: r(1) * 100, tamanho: 3 + r(2) * 6, duracao: 9 + r(3) * 12, atraso: -r(4) * 20, deriva: (r(5) - 0.5) * 80, opacidade: 0.45 + r(6) * 0.5 };
});

function Luzinhas() {
  return (
    <svg className="absolute inset-x-0 top-0 h-16 w-full" viewBox="0 0 1000 64" preserveAspectRatio="none" aria-hidden>
      {/* Fio em ondas */}
      <path d={"M0,6 " + Array.from({ length: 5 }, (_, k) => `Q${k * 200 + 100},40 ${k * 200 + 200},6`).join(" ")} fill="none" stroke="#1d2b1d" strokeWidth="2.5" />
      {Array.from({ length: LAMPADAS }, (_, i) => {
        const x = (i + 0.5) * (1000 / LAMPADAS);
        const fase = (x % 200) / 200; // posição dentro da onda
        const y = 6 + 34 * 4 * fase * (1 - fase) * 0.5 + 6;
        const cor = CORES[i % CORES.length];
        return (
          <g key={i} style={{ animation: `piscar ${1.2 + (i % 4) * 0.35}s ease-in-out ${(i % 7) * 0.23}s infinite alternate` }}>
            <rect x={x - 3} y={y - 7} width="6" height="6" rx="1.5" fill="#2b2b2b" />
            <ellipse cx={x} cy={y + 6} rx="6" ry="9" fill={cor} style={{ filter: `drop-shadow(0 0 6px ${cor}) drop-shadow(0 0 14px ${cor})` }} />
          </g>
        );
      })}
    </svg>
  );
}

function Neve() {
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      {flocos.map((f, i) => (
        <span
          key={i}
          className="absolute -top-4 rounded-full bg-white"
          style={{
            left: `${f.left}%`,
            width: f.tamanho,
            height: f.tamanho,
            opacity: f.opacidade,
            animation: `nevar ${f.duracao}s linear ${f.atraso}s infinite`,
            ["--deriva" as string]: `${f.deriva}px`,
            filter: "blur(0.5px)",
          }}
        />
      ))}
    </div>
  );
}

/** Papai Noel desenhado aqui mesmo (ilustração própria), acenando. */
export function PapaiNoel({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 240" className={className} role="img" aria-label="Papai Noel acenando">
      {/* braço acenando */}
      <g style={{ transformOrigin: "176px 150px", animation: "acenar 1.6s ease-in-out infinite" }}>
        <path d="M168 160 Q190 130 196 104" stroke="#c8102e" strokeWidth="18" strokeLinecap="round" fill="none" />
        <circle cx="198" cy="98" r="12" fill="#fff" />
        <circle cx="199" cy="86" r="10" fill="#f4c7a1" />
      </g>
      {/* corpo */}
      <path d="M40 240 Q44 170 110 160 Q176 170 180 240 Z" fill="#c8102e" />
      <rect x="40" y="205" width="140" height="14" fill="#1b1b1b" />
      <rect x="98" y="203" width="24" height="18" rx="3" fill="#ffd34d" />
      <rect x="104" y="208" width="12" height="8" rx="1.5" fill="#1b1b1b" />
      {/* barba */}
      <path d="M58 118 Q56 190 110 200 Q164 190 162 118 Q140 138 110 136 Q80 138 58 118 Z" fill="#fff" />
      {/* rosto */}
      <ellipse cx="110" cy="108" rx="40" ry="36" fill="#f4c7a1" />
      <circle cx="84" cy="118" r="8" fill="#ff8f8f" opacity="0.6" />
      <circle cx="136" cy="118" r="8" fill="#ff8f8f" opacity="0.6" />
      {/* olhos piscando */}
      <g style={{ transformOrigin: "110px 102px", animation: "olhos 4s infinite" }}>
        <ellipse cx="96" cy="102" rx="4.5" ry="5.5" fill="#1b1b1b" />
        <ellipse cx="124" cy="102" rx="4.5" ry="5.5" fill="#1b1b1b" />
      </g>
      <path d="M88 92 Q96 86 104 91" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M116 91 Q124 86 132 92" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" />
      <circle cx="110" cy="116" r="7" fill="#e8977a" />
      {/* bigode e sorriso */}
      <path d="M110 124 Q96 118 82 128 Q96 136 110 128 Q124 136 138 128 Q124 118 110 124 Z" fill="#fff" />
      <path d="M100 138 Q110 146 120 138" stroke="#a33" strokeWidth="3" strokeLinecap="round" fill="none" />
      {/* gorro */}
      <path d="M68 86 Q78 30 132 26 Q176 30 186 72 Q168 52 150 58 Q156 72 152 86 Z" fill="#c8102e" />
      <rect x="62" y="78" width="96" height="20" rx="10" fill="#fff" />
      <circle cx="188" cy="74" r="12" fill="#fff" />
    </svg>
  );
}

/** Camada de Natal por cima da tela (luzinhas + neve + Papai Noel no meio do topo). */
export function CamadaNatal() {
  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      <Neve />
      <Luzinhas />
      <div className="absolute left-1/2 top-8 hidden -translate-x-1/2 flex-col items-center lg:flex" style={{ animation: "balancar 3.5s ease-in-out infinite" }}>
        <PapaiNoel className="h-32 w-32 drop-shadow-[0_10px_20px_rgba(0,0,0,0.6)] xl:h-36 xl:w-36" />
        <p className="-mt-1 rounded-full bg-[#0f5132] px-4 py-1 font-display text-xl uppercase tracking-wide text-white shadow-lg ring-2 ring-[#ffd34d] xl:text-2xl">Feliz Natal!</p>
      </div>
      <style>{`
        @keyframes piscar { from { opacity: 1 } to { opacity: 0.25 } }
        @keyframes nevar { from { transform: translate(0, -10px) } to { transform: translate(var(--deriva), 110vh) } }
        @keyframes acenar { 0%, 100% { transform: rotate(0deg) } 50% { transform: rotate(-18deg) } }
        @keyframes balancar { 0%, 100% { transform: translate(-50%, 0) } 50% { transform: translate(-50%, -6px) } }
        @keyframes olhos { 0%, 92%, 100% { transform: scaleY(1) } 95% { transform: scaleY(0.1) } }
        @media (prefers-reduced-motion: reduce) { .pointer-events-none * { animation: none !important } }
      `}</style>
    </div>
  );
}
