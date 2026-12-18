export default function Loading() {
  return (
    <div className="mx-auto max-w-[1600px] space-y-3 px-4 py-6">
      <div className="h-8 w-40 animate-pulse rounded bg-muted" />
      <div className="flex gap-3">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="h-80 w-80 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
