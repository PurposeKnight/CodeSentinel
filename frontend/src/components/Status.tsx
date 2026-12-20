export default function Status({ value }: { value: string }) {
  const labels: Record<string, string> = {
    completed: "Passed",
    failed: "Needs attention",
    pending: "Queued",
    running: "In progress",
    online: "Online",
    offline: "Offline",
    simulated: "Simulated",
    ok: "Healthy",
    "on-demand": "On demand",
  };
  return (
    <span className={`status status-${value}`}>
      <span />
      {labels[value] || value}
    </span>
  );
}
