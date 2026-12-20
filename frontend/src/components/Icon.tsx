import type { CSSProperties } from "react";
const paths: Record<string, string> = {
  shield: "M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7l-9-4Z M8 12l3 3 5-6",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  repo: "M4 4h16v16H4z M8 4v16 M12 8h4 M12 12h4",
  review: "M7 3h10v4H7z M5 5H3v16h18V5h-2 M7 12l2 2 4-4 M7 18h10",
  activity: "M2 12h5l3-8 4 16 3-8h5",
  book: "M12 6c-3-3-8-3-10-1v15c3-2 7-2 10 0 3-2 7-2 10 0V5c-2-2-7-2-10 1v14",
  plus: "M12 5v14 M5 12h14",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  search: "M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15 M16 16l5 5",
  check: "M5 12l4 4L19 6",
  close: "M6 6l12 12 M6 18 18 6",
  chevron: "M9 5l7 7-7 7",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2",
  settings: "M4 7h16 M4 17h16 M8 4v6 M16 14v6",
  download: "M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4",
  external: "M14 3h7v7 M21 3 10 14 M10 3H3v18h18v-7",
  logout: "M9 3H3v18h6 M12 12h10 M17 7l5 5-5 5",
  alert: "M12 3 2 21h20L12 3Z M12 9v5 M12 17h.01",
  refresh: "M20 7a9 9 0 1 0 1 8 M20 2v6h-6",
  code: "m8 6-6 6 6 6 M16 6l6 6-6 6 M14 3l-4 18",
  branch: "M6 3v12a4 4 0 0 0 4 4h8 M18 3v6a4 4 0 0 1-4 4H6",
};
export default function Icon({
  name,
  size = 20,
  style,
}: {
  name: string;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      <path d={paths[name] || paths.shield} />
    </svg>
  );
}
