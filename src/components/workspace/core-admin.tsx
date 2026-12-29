import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { KeyRound, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Empty, errText } from "./common";
import { Status } from "./dashboard";
import { coreAdminQuery, type CoreAdminData } from "@/lib/zai-core/query";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import {
  getCoreAdmin,
  initializeCore,
  manageCore,
  manageCoreTenant,
  provisionCore,
  rotateCore,
  updateCoreClient,
} from "@/lib/zai-core.functions";
import { CORE_MODELS } from "@/lib/zai-core/contracts";

const scopes = ["inference:read", "inference:write"] as const;
type Scope = (typeof scopes)[number];
type Model = (typeof CORE_MODELS)[number];
type Tenant = CoreAdminData["tenants"][number];
type Client = CoreAdminData["clients"][number];
type KeyMetadata = CoreAdminData["keys"][number];
type ProvisionInput = {
  tenant: string;
  app: string;
  expiresAt: string;
  scopes: Scope[];
  models: Model[];
  rpm: number;
  quota: number;
};
type ClientUpdateInput = {
  clientId: string;
  scopes: Scope[];
  models: Model[];
  rpm: number;
  quota: number;
};

const fmt = (value: string | null) => (value ? new Date(value).toLocaleString() : "—");
const model = CORE_MODELS[0];

function useCoreRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["zai-core-admin"] });
}

function useCoreMutation<T>(fn: (input: T) => Promise<unknown>, message: string) {
  const refresh = useCoreRefresh();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await refresh();
      toast.success(message);
    },
    onError: (error) => toast.error(errText(error)),
  });
}

function expiryFromLocal(value: string) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) throw new Error("Choose a future expiry date.");
  return date.toISOString();
}

function ScopeChoices({ value, onChange }: { value: Scope[]; onChange: (next: Scope[]) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">Scopes</legend>
      <div className="mt-2 flex flex-wrap gap-4">
        {scopes.map((scope) => (
          <label key={scope} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value.includes(scope)}
              onChange={() =>
                onChange(
                  value.includes(scope)
                    ? value.filter((item) => item !== scope)
                    : [...value, scope],
                )
              }
            />
            <span className="font-mono text-xs">{scope}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ProvisionForm({
  initialized,
  credentialPresent,
}: {
  initialized: boolean;
  credentialPresent: boolean;
}) {
  const provision = useServerFn(provisionCore);
  const [tenant, setTenant] = useState("");
  const [app, setApp] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<Scope[]>([...scopes]);
  const [rpm, setRpm] = useState(10);
  const [quota, setQuota] = useState(100);
  const mutation = useCoreMutation<ProvisionInput>(
    async (input) => provision({ data: input }),
    "Client provisioned",
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedScopes.length) {
      toast.error("Select at least one scope.");
      return;
    }
    try {
      mutation.mutate({
        tenant: tenant.trim(),
        app: app.trim(),
        expiresAt: expiryFromLocal(expiresAt),
        scopes: selectedScopes,
        models: [model],
        rpm,
        quota,
      });
    } catch (error) {
      toast.error(errText(error));
    }
  }

  return (
    <section className="rounded-md border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <KeyRound className="mt-1 size-5 shrink-0 text-primary" />
        <div>
          <h2 className="font-semibold">Provision a client</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Store only a hash of the server-only credential saved in Project Settings → Secrets. The
            raw credential is never displayed or returned.
          </p>
        </div>
      </div>
      {!initialized && (
        <p className="mt-4 text-sm text-warning">
          Initialize ZAI CORE before provisioning a client.
        </p>
      )}
      {initialized && !credentialPresent && (
        <p className="mt-4 text-sm text-warning">
          Add ZAI_CORE_SERVICE_KEY in Project Settings → Secrets before provisioning. Do not paste
          it into chat.
        </p>
      )}
      <form className="mt-5 grid gap-4 md:grid-cols-2" onSubmit={submit}>
        <label className="text-sm font-medium">
          Tenant slug
          <Input
            className="mt-2"
            required
            pattern="[a-z0-9-]{2,64}"
            value={tenant}
            onChange={(event) => setTenant(event.target.value)}
            placeholder="example-tenant"
          />
        </label>
        <label className="text-sm font-medium">
          App slug
          <Input
            className="mt-2"
            required
            pattern="[a-z0-9-]{2,64}"
            value={app}
            onChange={(event) => setApp(event.target.value)}
            placeholder="example-app"
          />
        </label>
        <label className="text-sm font-medium">
          Key expiry
          <Input
            className="mt-2"
            required
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
          />
        </label>
        <label className="text-sm font-medium">
          Allowed model
          <Input className="mt-2 font-mono text-xs" readOnly value={model} />
        </label>
        <label className="text-sm font-medium">
          Requests per minute
          <Input
            className="mt-2"
            type="number"
            min={1}
            max={1000}
            value={rpm}
            onChange={(event) => setRpm(Number(event.target.value))}
          />
        </label>
        <label className="text-sm font-medium">
          Daily quota
          <Input
            className="mt-2"
            type="number"
            min={1}
            max={100000}
            value={quota}
            onChange={(event) => setQuota(Number(event.target.value))}
          />
        </label>
        <div className="md:col-span-2">
          <ScopeChoices value={selectedScopes} onChange={setSelectedScopes} />
        </div>
        <div className="md:col-span-2">
          <Button type="submit" disabled={!initialized || !credentialPresent || mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin" />}Provision from saved
            credential
          </Button>
        </div>
      </form>
    </section>
  );
}

function TenantRow({ tenant }: { tenant: Tenant }) {
  const manage = useServerFn(manageCoreTenant);
  const [name, setName] = useState(tenant.name);
  const mutation = useCoreMutation<{ name: string; enabled: boolean }>(
    async (input) => manage({ data: { tenantId: tenant.id, ...input } }),
    "Tenant updated",
  );
  return (
    <div className="border-b border-border py-4 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">{tenant.slug}</p>
          <p className="mt-1 text-xs text-muted-foreground">Created {fmt(tenant.created_at)}</p>
        </div>
        <Status value={tenant.enabled ? "enabled" : "disabled"} />
      </div>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate({ name: name.trim(), enabled: tenant.enabled });
        }}
      >
        <label className="min-w-0 flex-1 text-xs font-medium">
          Display name
          <Input
            className="mt-1"
            required
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <Button type="submit" size="sm" variant="outline" disabled={mutation.isPending}>
          Save
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate({ name: name.trim(), enabled: !tenant.enabled })}
        >
          {tenant.enabled ? "Disable" : "Enable"}
        </Button>
      </form>
    </div>
  );
}

function ClientPolicyForm({ client }: { client: Client }) {
  const update = useServerFn(updateCoreClient);
  const [selectedScopes, setSelectedScopes] = useState<Scope[]>(
    client.scopes.filter((scope): scope is Scope => scopes.includes(scope as Scope)),
  );
  const [selectedModel, setSelectedModel] = useState<Model>(
    CORE_MODELS.find((item) => client.allowed_models.includes(item)) ?? model,
  );
  const [rpm, setRpm] = useState(client.requests_per_minute);
  const [quota, setQuota] = useState(client.daily_quota);
  const mutation = useCoreMutation<ClientUpdateInput>(
    async (input) => update({ data: input }),
    "Client policy updated",
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedScopes.length) {
      toast.error("Select at least one scope.");
      return;
    }
    mutation.mutate({
      clientId: client.id,
      scopes: selectedScopes,
      models: [selectedModel],
      rpm,
      quota,
    });
  }
  return (
    <form className="mt-4 grid gap-3 rounded-md bg-muted/40 p-4 md:grid-cols-3" onSubmit={submit}>
      <div className="md:col-span-3">
        <ScopeChoices value={selectedScopes} onChange={setSelectedScopes} />
      </div>
      <label className="text-xs font-medium">
        Model
        <select
          className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          value={selectedModel}
          onChange={(event) => setSelectedModel(event.target.value as Model)}
        >
          {CORE_MODELS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-medium">
        Requests / minute
        <Input
          className="mt-1"
          type="number"
          min={1}
          max={1000}
          value={rpm}
          onChange={(event) => setRpm(Number(event.target.value))}
        />
      </label>
      <label className="text-xs font-medium">
        Daily quota
        <Input
          className="mt-1"
          type="number"
          min={1}
          max={100000}
          value={quota}
          onChange={(event) => setQuota(Number(event.target.value))}
        />
      </label>
      <div className="md:col-span-3">
        <Button type="submit" size="sm" variant="outline" disabled={mutation.isPending}>
          Save policy
        </Button>
      </div>
    </form>
  );
}

function RotateForm({
  clientId,
  credentialPresent,
}: {
  clientId: string;
  credentialPresent: boolean;
}) {
  const rotate = useServerFn(rotateCore);
  const [expiresAt, setExpiresAt] = useState("");
  const mutation = useCoreMutation<{ clientId: string; expiresAt: string }>(
    async (input) => rotate({ data: input }),
    "Rotation key provisioned",
  );
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-2 rounded-md bg-muted/40 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        try {
          mutation.mutate({ clientId, expiresAt: expiryFromLocal(expiresAt) });
        } catch (error) {
          toast.error(errText(error));
        }
      }}
    >
      <label className="min-w-0 flex-1 text-xs font-medium">
        New key expiry
        <Input
          className="mt-1"
          required
          type="datetime-local"
          value={expiresAt}
          onChange={(event) => setExpiresAt(event.target.value)}
        />
      </label>
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={!credentialPresent || mutation.isPending}
      >
        Rotate from saved credential
      </Button>
      {!credentialPresent && (
        <p className="w-full text-xs text-warning">
          Add ZAI_CORE_ROTATION_KEY in Project Settings → Secrets first.
        </p>
      )}
    </form>
  );
}

function ClientCard({
  client,
  tenants,
  keys,
  rotationPresent,
}: {
  client: Client;
  tenants: Tenant[];
  keys: KeyMetadata[];
  rotationPresent: boolean;
}) {
  const manage = useServerFn(manageCore);
  const mutation = useCoreMutation<{ enabled: boolean; revokeKey?: string }>(
    async (input) =>
      manage({
        data: {
          clientId: client.id,
          enabled: input.enabled,
          ...(input.revokeKey ? { revokeKey: input.revokeKey } : {}),
        },
      }),
    "Client access updated",
  );
  const tenant = tenants.find((item) => item.id === client.tenant_id);
  const clientKeys = keys.filter((key) => key.client_id === client.id);
  return (
    <article className="rounded-md border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">{client.slug}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {tenant?.slug ?? "Unknown tenant"} · {client.scopes.join(", ")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Status value={client.enabled ? "enabled" : "disabled"} />
          <Button
            size="sm"
            variant="ghost"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate({ enabled: !client.enabled })}
          >
            {client.enabled ? "Disable" : "Enable"}
          </Button>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {client.requests_per_minute} requests/minute · {client.daily_quota}/day ·{" "}
        {client.allowed_models.join(", ")}
      </p>
      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-medium">Edit policy</summary>
        <ClientPolicyForm client={client} />
      </details>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium">Rotate key</summary>
        <RotateForm clientId={client.id} credentialPresent={rotationPresent} />
      </details>
      <div className="mt-5">
        <h3 className="text-sm font-medium">Key metadata</h3>
        {clientKeys.length ? (
          <div className="mt-2 space-y-3">
            {clientKeys.map((keyRow) => (
              <div key={keyRow.id} className="rounded border border-border p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono">{keyRow.key_id}</span>
                  <Status value={keyRow.revoked_at ? "revoked" : "active"} />
                </div>
                <p className="mt-2 text-muted-foreground">
                  Expires {fmt(keyRow.expires_at)} · Last used {fmt(keyRow.last_used_at)}
                  {keyRow.revoked_at ? ` · Revoked ${fmt(keyRow.revoked_at)}` : ""}
                </p>
                {!keyRow.revoked_at && (
                  <Button
                    className="mt-3"
                    size="sm"
                    variant="ghost"
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation.mutate({ enabled: client.enabled, revokeKey: keyRow.id })
                    }
                  >
                    Revoke key
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">No keys have been provisioned.</p>
        )}
      </div>
    </article>
  );
}

function UsageTable({ data }: { data: CoreAdminData }) {
  if (!data.requests.length)
    return (
      <Empty
        title="No API requests"
        text="Inference requests will appear here with status, latency and character counts; prompts and responses are not stored."
      />
    );
  return (
    <div className="overflow-x-auto border-y border-border">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="py-3 pr-4">When</th>
            <th className="pr-4">Client</th>
            <th className="pr-4">Model</th>
            <th className="pr-4">Status</th>
            <th className="pr-4">HTTP</th>
            <th className="pr-4">Latency</th>
            <th>Chars</th>
          </tr>
        </thead>
        <tbody>
          {data.requests.map((request) => {
            const client = data.clients.find((item) => item.id === request.client_id);
            return (
              <tr key={request.request_id} className="border-t border-border">
                <td className="whitespace-nowrap py-3 pr-4 text-xs">{fmt(request.created_at)}</td>
                <td className="pr-4 text-xs">
                  {client?.slug ?? "Unknown"} · {request.stream ? "SSE" : "JSON"}
                </td>
                <td className="max-w-48 truncate pr-4 font-mono text-xs">{request.model}</td>
                <td className="pr-4">
                  <Status value={request.status} />
                  {request.error_code && (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {request.error_code}
                    </span>
                  )}
                </td>
                <td className="pr-4 text-xs">{request.http_status ?? "—"}</td>
                <td className="pr-4 text-xs">{request.latency_ms ?? "—"} ms</td>
                <td className="text-xs">
                  {request.input_chars} / {request.output_chars}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AuditTable({ data }: { data: CoreAdminData }) {
  if (!data.audit.length)
    return (
      <Empty
        title="No ZAI CORE audit entries"
        text="Provisioning, policy changes, rotation and revocation will be listed here."
      />
    );
  return (
    <div className="border-y border-border">
      {data.audit.map((entry) => {
        const client = data.clients.find((item) => item.id === entry.client_id);
        return (
          <div
            key={entry.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 text-sm last:border-b-0"
          >
            <div>
              <p className="font-mono text-xs">{entry.action}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {client?.slug ?? "Core configuration"}
              </p>
            </div>
            <span className="text-xs text-muted-foreground">{fmt(entry.created_at)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CoreAdminPage() {
  const { data } = useSuspenseQuery(coreAdminQuery);
  const queryClient = useQueryClient();
  const initialize = useServerFn(initializeCore);
  const initMutation = useMutation({
    mutationFn: () => initialize(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["zai-core-admin"] });
      toast.success("ZAI CORE initialized");
    },
    onError: (error) => toast.error(errText(error)),
  });
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="ZAI CORE"
        description="Tenant-scoped, inference-only API access for approved App Sites services. Internal workspace data and agent execution remain private."
        action={
          <Button
            variant="outline"
            onClick={() => queryClient.invalidateQueries({ queryKey: ["zai-core-admin"] })}
          >
            <RefreshCw />
            Refresh
          </Button>
        }
      />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border border-border p-4">
          <p className="text-xs text-muted-foreground">Core configuration</p>
          <p className="mt-2 font-medium">{data.initialized ? "Initialized" : "Not initialized"}</p>
        </div>
        <div className="rounded-md border border-border p-4">
          <p className="text-xs text-muted-foreground">Internal gate</p>
          <p className="mt-2 font-medium">
            {data.gatePresent ? "Secret present" : "Secret missing"}
          </p>
        </div>
        <div className="rounded-md border border-border p-4">
          <p className="text-xs text-muted-foreground">Provider credentials</p>
          <p className="mt-2 font-medium">{data.providerConfigured ? "Present" : "Missing"}</p>
        </div>
        <div className="rounded-md border border-border p-4">
          <p className="text-xs text-muted-foreground">Clients / requests</p>
          <p className="mt-2 font-medium">
            {data.clients.length} / {data.requests.length}
          </p>
        </div>
      </div>
      {!data.initialized && (
        <section className="mb-8 rounded-md border border-border bg-card p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-1 size-5 text-primary" />
            <div>
              <h2 className="font-semibold">Initialize the isolated API</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                This records only a hash of the internal RPC gate. It does not create a service key
                or connect any external app.
              </p>
            </div>
          </div>
          {data.gatePresent ? (
            <Button
              className="mt-4"
              disabled={initMutation.isPending}
              onClick={() => initMutation.mutate()}
            >
              {initMutation.isPending && <Loader2 className="animate-spin" />}Initialize ZAI CORE
            </Button>
          ) : (
            <p className="mt-4 text-sm text-warning">
              Add ZAI_CORE_RPC_SECRET in Project Settings → Secrets before initializing.
            </p>
          )}
        </section>
      )}
      <div className="space-y-8">
        <ProvisionForm
          initialized={data.initialized}
          credentialPresent={data.provisioningPresent}
        />
        <section>
          <h2 className="mb-4 font-semibold">Tenants</h2>
          {data.tenants.length ? (
            <div className="border-y border-border">
              {data.tenants.map((tenant) => (
                <TenantRow key={tenant.id} tenant={tenant} />
              ))}
            </div>
          ) : (
            <Empty title="No tenants" text="Provision a client to create its tenant." />
          )}
        </section>
        <section>
          <h2 className="mb-4 font-semibold">Clients and keys</h2>
          {data.clients.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {data.clients.map((client) => (
                <ClientCard
                  key={client.id}
                  client={client}
                  tenants={data.tenants}
                  keys={data.keys}
                  rotationPresent={data.rotationPresent}
                />
              ))}
            </div>
          ) : (
            <Empty title="No clients" text="No external application has access to ZAI CORE." />
          )}
        </section>
        <section>
          <h2 className="mb-4 font-semibold">Usage and request accounting</h2>
          <UsageTable data={data} />
        </section>
        <section>
          <h2 className="mb-4 font-semibold">ZAI CORE audit</h2>
          <AuditTable data={data} />
        </section>
      </div>
    </>
  );
}
