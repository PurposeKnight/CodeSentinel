export default function Loading() {
  return (
    <main className="main-wrapper" role="status" aria-label="Loading workspace">
      <div className="skeleton skeleton-title" />
      <div className="metrics-grid">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="skeleton skeleton-card" />
        ))}
      </div>
      <div className="skeleton skeleton-table" />
      <span className="sr-only">Loading your workspace…</span>
    </main>
  );
}
