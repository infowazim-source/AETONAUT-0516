import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  Users,
  Wallet,
  TrendingUp,
  Percent,
  Pencil,
  Trash2,
  Check,
  Trash,
  UserRound,
} from "lucide-react";
import { Layout, PageHeader } from "../components/layout";
import { GradientButton } from "../components/ui/info-card";
import { KpiCard, Pill, statusTone, TabBar, Panel, InfoGrid } from "../components/hub/hub-ui";
import { AgentForm } from "../components/hub/agent-form";
import { Field, TextInput, AccentButton } from "../components/po/po-fields";
import { fmtMoney, fmtDateShort } from "../lib/format";
import {
  AGENT_TYPES,
  AGENT_STATUSES,
  type AgentInput,
} from "../types/supplier";

/* eslint-disable @typescript-eslint/no-explicit-any */

const TABS = [
  { key: "profile", label: "Profile" },
  { key: "notes", label: "Notes" },
];

function useChild(agentId: number, path: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["agent", agentId] });
    qc.invalidateQueries({ queryKey: ["agents"] });
  };
  const create = useMutation({
    mutationFn: async (body: any) => {
      const res = await fetch(`/api/agents/${agentId}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: async (rowId: number) => {
      await fetch(`/api/agents/${agentId}/${path}/${rowId}`, { method: "DELETE" });
    },
    onSuccess: invalidate,
  });
  return { create, remove };
}

function NotesTab({ data, agentId }: { data: any; agentId: number }) {
  const { create, remove } = useChild(agentId, "notes");
  const [text, setText] = useState("");
  const rows = data.notes as any[];
  return (
    <Panel title="Notes & Activity">
      <div className="flex items-end gap-3 mb-4">
        <Field label="Add Note" className="flex-1">
          <TextInput value={text} onChange={setText} placeholder="Agreed 3% override for Q4…" />
        </Field>
        <AccentButton
          onClick={() => {
            if (!text.trim()) return;
            create.mutate({ kind: "Note", actor: "Staff", content: text });
            setText("");
          }}
          className="py-2.5"
        >
          <Plus size={14} /> Add
        </AccentButton>
      </div>
      {rows.length === 0 ? (
        <p className="text-[13px] text-gray-400 py-6 text-center">No notes yet.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-3 border border-gray-100 rounded-xl px-4 py-3">
              <div className="flex items-start gap-3">
                <Pill label={n.kind} tone={n.kind === "Audit" ? "violet" : "gray"} />
                <div>
                  <p className="text-[13px] text-gray-800">{n.content}</p>
                  <p className="text-[10px] text-gray-400 mt-1">
                    {n.actor} · {fmtDateShort(new Date(n.createdAt).toISOString().slice(0, 10))}
                  </p>
                </div>
              </div>
              <button onClick={() => remove.mutate(n.id)} className="text-gray-300 hover:text-red-600 p-1">
                <Trash size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function AgentsPage() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tab, setTab] = useState("profile");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);

  const listQuery = useQuery({ queryKey: ["agents"], queryFn: async () => (await fetch("/api/agents")).json() });
  const list: any[] = listQuery.data?.agents ?? [];
  const summary = listQuery.data?.summary;
  const activeId = selectedId ?? list[0]?.id ?? null;

  const detailQuery = useQuery({
    queryKey: ["agent", activeId],
    enabled: !!activeId,
    queryFn: async () => (await fetch(`/api/agents/${activeId}`)).json(),
  });
  const detail = detailQuery.data;

  const saveMutation = useMutation({
    mutationFn: async (v: AgentInput) => {
      const res = await fetch(editing ? `/api/agents/${editing.id}` : "/api/agents", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (row) => {
      setFormOpen(false);
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["agents"] });
      qc.invalidateQueries({ queryKey: ["agent", row.id] });
      setSelectedId(row.id);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`/api/agents/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ["agents"] });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((a) => {
      if (typeFilter && a.agentType !== typeFilter) return false;
      if (statusFilter && a.status !== statusFilter) return false;
      if (!q) return true;
      return [a.name, a.agentCode, a.company, a.email, a.salesExecutive]
        .filter(Boolean)
        .some((v: string) => String(v).toLowerCase().includes(q));
    });
  }, [list, search, typeFilter, statusFilter]);

  return (
    <Layout>
      <PageHeader
        title="Agent Hub"
        subtitle="Travel agents, sub-agents and corporate clients — production, commission and receivables"
        actions={
          <GradientButton
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <span className="flex items-center gap-1.5">
              <Plus size={16} /> New Agent
            </span>
          </GradientButton>
        }
      />

      <div className="p-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <KpiCard
            label="Total Agents"
            value={String(summary?.count ?? 0)}
            sub={`${summary?.active ?? 0} active`}
            icon={<Users size={16} />}
          />
          <KpiCard
            label="Agent Production"
            value={fmtMoney(summary?.totalSales ?? 0)}
            icon={<TrendingUp size={16} />}
            accent="bg-emerald-50 text-emerald-600"
          />
          <KpiCard
            label="Commission Payable"
            value={fmtMoney(summary?.totalCommission ?? 0)}
            icon={<Percent size={16} />}
            accent="bg-violet-50 text-violet-600"
          />
          <KpiCard
            label="Agent Receivables"
            value={fmtMoney(summary?.outstanding ?? 0)}
            icon={<Wallet size={16} />}
            accent="bg-red-50 text-red-600"
            valueClass="text-red-600"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-10 gap-6 items-start">
          <div className="lg:col-span-3 bg-white border border-gray-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-gray-100 space-y-3">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search agent, code, company…"
                  className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="border border-gray-200 rounded-xl px-2.5 py-2 text-[12px] text-gray-700"
                >
                  <option value="">All Types</option>
                  {AGENT_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="border border-gray-200 rounded-xl px-2.5 py-2 text-[12px] text-gray-700"
                >
                  <option value="">All Status</option>
                  {AGENT_STATUSES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="max-h-[720px] overflow-y-auto divide-y divide-gray-50">
              {filtered.length === 0 && <p className="text-[13px] text-gray-400 text-center py-12">No agents found.</p>}
              {filtered.map((a) => {
                const on = a.id === activeId;
                return (
                  <button
                    key={a.id}
                    onClick={() => {
                      setSelectedId(a.id);
                      setTab("profile");
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      on ? "bg-gradient-to-r from-blue-50 to-violet-50" : "hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-gray-900 truncate">{a.name}</p>
                        <p className="text-[11px] text-gray-400 font-mono">
                          {a.agentCode}
                          {a.company ? ` · ${a.company}` : ""}
                        </p>
                      </div>
                      <Pill label={a.status} tone={statusTone(a.status)} />
                    </div>
                    <div className="flex items-center justify-between mt-2.5">
                      <span className="text-[10px] uppercase tracking-wide text-gray-400">{a.agentType}</span>
                      <span
                        className={`text-[12px] font-semibold tabular-nums ${a.outstanding > 0 ? "text-red-600" : "text-gray-400"}`}
                      >
                        {fmtMoney(a.outstanding)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-5">
            {!detail?.agent ? (
              <div className="bg-white border border-gray-200 rounded-2xl py-24 text-center">
                <UserRound size={28} className="mx-auto text-gray-300" />
                <p className="text-[14px] font-medium text-gray-700 mt-3">No agent selected</p>
                <p className="text-[12px] text-gray-400 mt-1">Create your first agent to start tracking production.</p>
              </div>
            ) : (
              <>
                <div className="bg-white border border-gray-200 rounded-2xl p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center text-white font-semibold">
                        {detail.agent.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h2 className="text-[18px] font-semibold text-gray-900 tracking-tight">{detail.agent.name}</h2>
                        <p className="text-[12px] text-gray-400 mt-0.5">
                          <span className="font-mono">{detail.agent.agentCode}</span> · {detail.agent.agentType} ·{" "}
                          {detail.agent.branch || detail.agent.country} · {detail.agent.currency}
                        </p>
                        <div className="flex items-center gap-2 mt-2">
                          <Pill label={detail.agent.status} tone={statusTone(detail.agent.status)} />
                          {detail.agent.salesExecutive && (
                            <Pill label={`Exec: ${detail.agent.salesExecutive}`} tone="blue" />
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setEditing(detail.agent);
                          setFormOpen(true);
                        }}
                        className="flex items-center gap-1.5 border border-gray-200 hover:border-blue-300 hover:text-blue-700 text-gray-600 text-xs font-medium px-3 py-2 rounded-lg"
                      >
                        <Pencil size={14} /> Edit
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Delete ${detail.agent.name} and all linked records?`))
                            deleteMutation.mutate(detail.agent.id);
                        }}
                        className="flex items-center gap-1.5 border border-gray-200 hover:border-red-300 hover:text-red-600 text-gray-600 text-xs font-medium px-3 py-2 rounded-lg"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-gray-200 rounded-2xl">
                  <TabBar
                    tabs={TABS.map((t) => ({ ...t }))}
                    active={tab}
                    onChange={setTab}
                  />
                  <div className="p-5 bg-[#F7F8FA] rounded-b-2xl">
                    {tab === "profile" && (
                      <div className="space-y-5">
                        <Panel title="Agent Information">
                          <InfoGrid
                            items={[
                              { label: "Agent Name", value: detail.agent.name },
                              { label: "Agent Code", value: <span className="font-mono">{detail.agent.agentCode}</span> },
                              { label: "Company", value: detail.agent.company },
                              { label: "Agent Type", value: detail.agent.agentType },
                              { label: "Branch", value: detail.agent.branch },
                              { label: "Country", value: detail.agent.country },
                              { label: "Currency", value: detail.agent.currency },
                              { label: "Sales Executive", value: detail.agent.salesExecutive },
                              {
                                label: "Status",
                                value: <Pill label={detail.agent.status} tone={statusTone(detail.agent.status)} />,
                              },
                            ]}
                          />
                        </Panel>
                        <Panel title="Contact Information">
                          <InfoGrid
                            items={[
                              { label: "Contact Person", value: detail.agent.contactPerson },
                              { label: "Mobile", value: detail.agent.mobile },
                              { label: "Office Number", value: detail.agent.officeNumber },
                              { label: "Email", value: detail.agent.email },
                              { label: "Address", value: detail.agent.address },
                              { label: "Remarks", value: detail.agent.remarks },
                            ]}
                          />
                        </Panel>
                      </div>
                    )}
                    {tab === "notes" && <NotesTab data={detail} agentId={detail.agent.id} />}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {formOpen && (
        <AgentForm
          initial={editing ?? undefined}
          saving={saveMutation.isPending}
          onCancel={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSave={(v) => saveMutation.mutate(v)}
        />
      )}
    </Layout>
  );
}
