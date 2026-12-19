import { Button } from "@/components/ui/button";

/** Échec d'une page du navigateur de catalogue, avec relance. */
export function CatalogueBrowseError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <p className="text-sm text-destructive">
      {error instanceof Error ? error.message : String(error)}
      <Button
        type="button"
        variant="link"
        className="ml-2 h-auto p-0"
        onClick={onRetry}
      >
        Retry
      </Button>
    </p>
  );
}

/** Tuiles d'attente de la première page (cartes 2/3, scellés carrés). */
export function CatalogueBrowseSkeleton({
  count,
  tileClassName,
}: {
  count: number;
  tileClassName: string;
}) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className={`${tileClassName} animate-pulse rounded-md bg-muted/60`}
        />
      ))}
    </div>
  );
}
