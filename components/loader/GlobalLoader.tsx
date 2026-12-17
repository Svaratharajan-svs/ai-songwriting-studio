
"use client";

export function GlobalLoader() {
  return (
    <div className="global-loader" role="status" aria-live="polite">
      <div className="global-loader-content">
        <div className="global-loader-spinner" />

        <h2>Loading...</h2>
        <p>Please wait while we prepare your experience.</p>
      </div>
    </div>
  );
}
