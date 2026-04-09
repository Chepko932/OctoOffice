import { useState } from "react";
import { createRemoteDirectory } from "../api/server-ssh";
import type { ServerNode } from "../types";

interface Props {
  servers: ServerNode[];
}

export function DashboardQuickActions({ servers }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [target, setTarget] = useState<"local" | string>("local");
  const [path, setPath] = useState("");
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  const sshServers = servers.filter((s) => s.ssh_config_json);

  const handleCreate = async () => {
    if (!path.trim()) return;
    setCreating(true);
    setResult(null);
    try {
      if (target === "local") {
        const res = await fetch("/api/projects/path-mkdir", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: path.trim() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to create directory");
        setResult({ success: true, message: `Local: ${data.path}` });
      } else {
        await createRemoteDirectory(target, path.trim());
        setResult({ success: true, message: `Remote: ${path.trim()}` });
      }
      setPath("");
    } catch (err) {
      setResult({ success: false, message: String(err) });
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        className="rounded border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-80"
        style={{
          borderColor: "var(--th-border)",
          color: "var(--th-text-primary)",
          background: "var(--th-bg-secondary)",
        }}
      >
        + New Folder
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div
            className="w-full max-w-sm rounded-lg border p-5 shadow-xl"
            style={{ background: "var(--th-bg-secondary)", borderColor: "var(--th-border)" }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold" style={{ color: "var(--th-text-heading)" }}>
                Create Folder
              </h3>
              <button
                onClick={() => {
                  setShowModal(false);
                  setResult(null);
                }}
                className="text-xs"
                style={{ color: "var(--th-text-secondary)" }}
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="text-[11px]" style={{ color: "var(--th-text-secondary)" }}>
                  Target
                </span>
                <select
                  className="mt-0.5 w-full rounded-lg border px-2 py-1.5 text-xs"
                  style={{
                    background: "var(--th-bg-primary)",
                    borderColor: "var(--th-border)",
                    color: "var(--th-text-primary)",
                  }}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  <option value="local">Local Machine</option>
                  {sshServers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (SSH)
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-[11px]" style={{ color: "var(--th-text-secondary)" }}>
                  Path
                </span>
                <input
                  className="mt-0.5 w-full rounded-lg border px-2 py-1.5 text-xs"
                  style={{
                    background: "var(--th-bg-primary)",
                    borderColor: "var(--th-border)",
                    color: "var(--th-text-primary)",
                  }}
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  placeholder={target === "local" ? "/home/adminis/Projects/new-project" : "/home/adminis/new-dir"}
                  onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                />
              </label>

              <button
                onClick={handleCreate}
                disabled={creating || !path.trim()}
                className="w-full rounded-lg py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
                style={{ background: "var(--th-accent)", color: "#fff" }}
              >
                {creating ? "Creating..." : "Create"}
              </button>

              {result && (
                <p
                  className="text-xs"
                  style={{ color: result.success ? "var(--th-success, #22c55e)" : "var(--th-error, #ef4444)" }}
                >
                  {result.success ? `✓ ${result.message}` : `✗ ${result.message}`}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
