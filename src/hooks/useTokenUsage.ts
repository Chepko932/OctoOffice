import { useEffect, useState, useCallback, useMemo } from "react";

interface TokenTotals {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}

interface AgentTokenData {
  tasks: Array<{
    task_id: string;
    provider: string;
    model: string;
    input_tokens: number;
    output_tokens: number;
    recorded_at: number;
  }>;
  totals: TokenTotals;
}

interface ProviderTokenData {
  providers: Array<{
    provider: string;
    model: string;
    total_input: number;
    total_output: number;
    task_count: number;
  }>;
}

export function useAgentTokenUsage(agentId: string | null) {
  const [data, setData] = useState<AgentTokenData | null>(null);

  const refresh = useCallback(() => {
    if (!agentId) {
      setData(null);
      return;
    }
    fetch(`/api/ops/token-usage/by-agent/${agentId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, [agentId]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 15_000);
    return () => clearInterval(interval);
  }, [refresh]);

  return data;
}

export function useProviderTokenUsage() {
  const [data, setData] = useState<ProviderTokenData | null>(null);

  const refresh = useCallback(() => {
    fetch("/api/ops/token-usage/by-provider")
      .then((res) => (res.ok ? res.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 30_000);
    return () => clearInterval(interval);
  }, [refresh]);

  return data;
}

export function useBulkAgentTokenUsage(agentIds: string[]) {
  const [dataMap, setDataMap] = useState<Map<string, TokenTotals>>(new Map());

  // Stable dependency key: sorted + joined so reorder does not trigger re-fetch
  const stableKey = useMemo(() => [...agentIds].sort().join(","), [agentIds]);

  useEffect(() => {
    if (stableKey === "") return;

    const ids = stableKey.split(",");

    const fetchBulk = () => {
      fetch("/api/ops/token-usage/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_ids: ids }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { usage: Record<string, TokenTotals> } | null) => {
          if (!data) return;
          const map = new Map<string, TokenTotals>();
          for (const [id, totals] of Object.entries(data.usage)) {
            map.set(id, totals);
          }
          setDataMap(map);
        })
        .catch(() => {
          /* keep previous data on transient failure */
        });
    };

    fetchBulk();
    const interval = setInterval(fetchBulk, 60_000);
    return () => clearInterval(interval);
  }, [stableKey]);

  return dataMap;
}

export type { TokenTotals, AgentTokenData, ProviderTokenData };
