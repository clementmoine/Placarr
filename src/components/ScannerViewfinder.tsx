/**
 * Viseur posé sur la caméra du scan : cadre assombri, quatre coins et ligne
 * laser animée. Porte ses propres `@keyframes` pour s'animer partout où il
 * est rendu.
 */
export function ScannerViewfinder() {
  return (
    <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
      <style>{`
        @keyframes scan-laser {
          0%, 100% { top: 10%; opacity: 0.4; }
          50% { top: 90%; opacity: 1; }
        }
      `}</style>
      <div className="w-4/5 max-w-[280px] aspect-[1.3/1] relative overflow-hidden rounded-2xl border border-white/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.65)]">
        <div className="absolute top-0 left-0 size-4 border-t-2 border-l-2 border-primary rounded-tl-lg" />
        <div className="absolute top-0 right-0 size-4 border-t-2 border-r-2 border-primary rounded-tr-lg" />
        <div className="absolute bottom-0 left-0 size-4 border-b-2 border-l-2 border-primary rounded-bl-lg" />
        <div className="absolute bottom-0 right-0 size-4 border-b-2 border-r-2 border-primary rounded-br-lg" />
        <div
          className="absolute left-0 right-0 h-0.5 bg-red-500 shadow-[0_0_8px_#ef4444,0_0_3px_#ef4444]"
          style={{ animation: "scan-laser 2.5s ease-in-out infinite" }}
        />
      </div>
    </div>
  );
}
