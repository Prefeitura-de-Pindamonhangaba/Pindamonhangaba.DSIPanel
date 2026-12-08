"use client";

export function PrintButton() {
  return (
    <button type="button" className="primary-button" onClick={() => window.print()}>
      Imprimir / salvar em PDF
    </button>
  );
}
