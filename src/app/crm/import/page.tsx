"use client";

import { useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ProspectImportPage() {
  const [result, setResult] = useState<string[]>([]);
  const [error, setError] = useState("");

  async function preview(formData: FormData) {
    setError("");
    const file = formData.get("file");
    if (!(file instanceof File)) {
      setError("Select a CSV file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("CSV file must be 5 MB or smaller.");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Only CSV files are supported.");
      return;
    }

    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) {
      setError("The CSV must include a header and at least one row.");
      return;
    }

    const headers = lines[0].split(",").map((header) => header.trim().toLowerCase());
    if (!headers.includes("business_name")) {
      setError("A business_name column is required.");
      return;
    }

    setResult(lines.slice(1, 11));
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h1 className="text-2xl font-semibold">Import prospects</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload a CSV containing business name and optional CRM fields.
          </p>
        </div>
        <form
          className="space-y-4 rounded-lg border bg-card p-5"
          action={preview}
        >
          <Input name="file" type="file" accept=".csv,text/csv" required />
          <p className="text-sm text-muted-foreground">
            Supported columns will include business_name, website, industry, location, phone, email,
            contact_name, designation, source, and notes.
          </p>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          {result.length > 0 ? (
            <div className="space-y-2">
              <p role="status" className="text-sm">Previewing {result.length} row(s). Import is not yet submitted.</p>
              <pre className="max-h-64 overflow-auto rounded-md border bg-muted p-3 text-xs">{result.join("\n")}</pre>
            </div>
          ) : null}
          <Button type="submit" variant="outline">Preview CSV</Button>
        </form>
      </div>
    </AppShell>
  );
}
