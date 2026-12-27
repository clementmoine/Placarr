import { cn } from "@/lib/shared/utils";

export type AdminStat = {
  label: string;
  value: string | number;
  className?: string;
};

/** Chiffres clés d'une section d'admin, sur une bande compacte. */
export function AdminStats({ stats }: { stats: readonly AdminStat[] }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3 rounded-lg border px-4 py-3">
      {stats.map(({ label, value, className }) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className={cn("text-xl font-semibold tabular-nums", className)}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
