import Link from "next/link";

export function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Harness Atlas home">
      <svg width="38" height="38" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
        <path d="M3 11 10 7v12l10-6 7 4-17 10v6l-7-4zm34 18-7 4V21l-10 6-7-4 17-10V7l7 4z" />
        <path d="m13 5 7-4 7 4v8l-7-4-7 4zm0 22 7 4 7-4v8l-7 4-7-4z" />
      </svg>
      Harness Atlas
    </Link>
  );
}
