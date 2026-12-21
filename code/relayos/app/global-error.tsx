"use client";
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (<html lang="en"><body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
    <main style={{ maxWidth: 420, padding: 24 }}><h1 style={{ fontSize: 22 }}>Something went wrong</h1>
      <p style={{ color: "#666", fontSize: 14 }}>The error was logged. Try again, and if it keeps happening, contact support.</p>
      <button onClick={reset} style={{ marginTop: 12, padding: "8px 16px", borderRadius: 6, border: 0, background: "#111", color: "#fff", cursor: "pointer" }}>Try again</button></main></body></html>);
}
