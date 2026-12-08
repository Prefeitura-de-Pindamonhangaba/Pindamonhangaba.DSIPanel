"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function NewReportForm({ defaults }: { defaults: { from: string; to: string } }) {
  const router = useRouter();
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [template, setTemplate] = useState<"monthly" | "blank">("monthly");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from, to, template, title: title.trim() || undefined }),
      });
      const body = (await response.json()) as { id?: string; message?: string };
      if (!response.ok || !body.id)
        throw new Error(body.message ?? "Não foi possível criar o relatório.");
      router.push(`/reports/${body.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Falha ao criar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="report-new" onSubmit={submit}>
      <div className="report-new-fields">
        <div>
          <label htmlFor="report-from">Início</label>
          <input
            id="report-from"
            type="date"
            value={from}
            max={to}
            onChange={(event) => setFrom(event.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="report-to">Fim</label>
          <input
            id="report-to"
            type="date"
            value={to}
            min={from}
            onChange={(event) => setTo(event.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="report-template">Modelo</label>
          <select
            id="report-template"
            value={template}
            onChange={(event) => setTemplate(event.target.value as "monthly" | "blank")}
          >
            <option value="monthly">Relatório mensal por categoria</option>
            <option value="blank">Documento em branco</option>
          </select>
        </div>
        <div className="report-new-title">
          <label htmlFor="report-title">Título (opcional)</label>
          <input
            id="report-title"
            value={title}
            maxLength={160}
            placeholder="Deixe vazio para gerar pelo período"
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? "Criando…" : "Criar relatório"}
        </button>
      </div>
      {error && (
        <p className="report-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
