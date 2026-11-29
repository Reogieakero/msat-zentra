"use client";

import * as React from "react";
import { useMutation } from "@tanstack/react-query";
import { ChevronDown, Loader2, TabletSmartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SidePanel } from "@/components/ui/side-panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiClient } from "@/lib/api/client";
import { toast } from "@/components/ui/sonner";
import { Pill } from "@/components/ui/pill";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { markSelfNotified } from "@/lib/realtime/coordinatorChannel";
import { apiErrorMessage } from "@/lib/api/errors";
import { useDock } from "@/components/dock/dock-store";
import type { AdmApprovalRow } from "@/services/coordinator/coordinator.types";
import styles from "./coordinator-devices-issue-dialog.module.css";

const DEVICE_TYPE_OPTIONS = ["Tablet", "Phone", "Laptop", "Chromebook"] as const;

/** Same field shell the advisory list drawers use, so the two match. */
const FIELD_CLASS =
  "h-8 rounded-lg border-input bg-transparent px-2.5 text-sm transition-[border-color,box-shadow] duration-150 focus-visible:border-amber-500 focus-visible:ring-2 focus-visible:ring-amber-500/25 dark:bg-transparent";

interface CoordinatorDevicesIssueDialogProps {
  open: boolean;

  candidates: AdmApprovalRow[];
  candidatesPending: boolean;
  onClose: () => void;

  onIssued: () => void;
}

export function CoordinatorDevicesIssueDialog({
  open,
  candidates,
  candidatesPending,
  onClose,
  onIssued,
}: CoordinatorDevicesIssueDialogProps) {
  const [profileId, setProfileId] = React.useState("");
  const [deviceType, setDeviceType] = React.useState<string>("Tablet");
  const [deviceSerial, setDeviceSerial] = React.useState("");
  const [conditionNotes, setConditionNotes] = React.useState("");
  const [issueError, setIssueError] = React.useState<string | null>(null);
  const [candidateQuery, setCandidateQuery] = React.useState("");
  const { startTask, completeTask, failTask } = useDock();
  const dockTaskRef = React.useRef<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = candidateQuery.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (r) =>
        r.student.toLowerCase().includes(q) ||
        r.lrn.toLowerCase().includes(q),
    );
  }, [candidateQuery, candidates]);
  const selectedCandidate =
    candidates.find((r) => r.id === profileId) ?? null;

  const close = React.useCallback(() => {
    setProfileId("");
    setDeviceSerial("");
    setConditionNotes("");
    setIssueError(null);
    setCandidateQuery("");
    onClose();
  }, [onClose]);

  const issueMutation = useMutation({
    mutationFn: async (vars: {
      admLearnerProfileId: string;
      deviceType: string;
      deviceSerial: string;
      conditionNotes?: string;
    }) => {
      const { data } = await apiClient.post("/api/adm/devices/issue", vars);
      return data;
    },
    onSuccess: (data, vars) => {
      const newId =
        typeof (data as { id?: unknown })?.id === "string"
          ? (data as { id: string }).id
          : null;
      if (newId) markSelfNotified(newId);
      if (dockTaskRef.current) {
        completeTask(dockTaskRef.current, "Device recorded as issued.");
        dockTaskRef.current = null;
      }
      onIssued();
      toast.success({
        title: "Device issued",
        description: `Serial ${vars.deviceSerial} recorded as issued.`,
      });
    },
    onError: (err) => {
      const message = apiErrorMessage(err);
      if (dockTaskRef.current) {
        failTask(dockTaskRef.current, message);
        dockTaskRef.current = null;
      }
      setIssueError(message);
      toast.error({ title: "Could not issue device", description: message });
    },
  });

  const submit = () => {
    const serial = deviceSerial.trim();
    if (!profileId || !serial) {
      setIssueError(
        "Select an approved learner case and enter the device serial number.",
      );
      return;
    }
    dockTaskRef.current = startTask({
      kind: "generic",
      title: "Issuing learning device",
      description: `${deviceType.trim()} · ${serial}${
        selectedCandidate ? ` · ${selectedCandidate.student}` : ""
      }`,
    });
    issueMutation.mutate({
      admLearnerProfileId: profileId,
      deviceType: deviceType.trim(),
      deviceSerial: serial,
      ...(conditionNotes.trim()
        ? { conditionNotes: conditionNotes.trim() }
        : {}),
    });
    close();
  };

  return (
    <SidePanel open={open} onClose={close} label="Issue device" width="md">
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-card">
        <header className="flex shrink-0 items-start gap-2.5 border-b border-border px-4 py-3">
          <span
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-500/10 text-amber-500"
            aria-hidden
          >
            <TabletSmartphone size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold leading-tight text-foreground">
              Issue device
            </h2>
            <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
              Records a learning device as issued to a principal-approved ADM
              learner with no device yet.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={issueMutation.isPending}
            aria-label="Close issue device"
            className="-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            <X size={15} aria-hidden />
          </button>
        </header>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="dev-profile">Approved learner case</Label>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    id="dev-profile"
                    variant="outline"
                    className="h-8 w-full justify-between gap-1.5 rounded-lg border-input bg-transparent px-2.5 text-sm font-normal transition-[border-color,box-shadow] duration-150 data-[state=open]:border-amber-500 data-[state=open]:ring-2 data-[state=open]:ring-amber-500/25"
                  >
                    {selectedCandidate ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <StudentMascot
                          name={selectedCandidate.student}
                          seed={selectedCandidate.lrn}
                          character={selectedCandidate.mascot ?? undefined}
                          size={24}
                        />
                        <span className="flex min-w-0 flex-col items-start gap-0.5">
                          <span className="max-w-full truncate text-[13px] font-semibold text-primary">
                            {selectedCandidate.student}
                          </span>
                          <Pill label="LRN">{selectedCandidate.lrn}</Pill>
                        </span>
                      </span>
                    ) : (
                      <span className="truncate text-muted-foreground">
                        Select an approved case…
                      </span>
                    )}
                    <ChevronDown aria-hidden className="shrink-0 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  className={`z-[70] ${styles.candidateMenu}`}
                >
                  <div className="p-1.5">
                    <Input
                      placeholder="Search approved cases…"
                      value={candidateQuery}
                      onChange={(e) => setCandidateQuery(e.target.value)}
                      aria-label="Search approved cases without devices"
                      className={FIELD_CLASS}
                    />
                  </div>

                  <div className="px-2.5 pb-1.5">
                    {candidatesPending && filtered.length === 0 ? (
                      <DropdownMenuItem disabled>
                        Loading cases…
                      </DropdownMenuItem>
                    ) : filtered.length === 0 ? (
                      <DropdownMenuItem disabled>
                        {candidateQuery.trim()
                          ? "No cases match this search."
                          : "Every approved case already has a device"}
                      </DropdownMenuItem>
                    ) : (
                      filtered.map((r) => (
                        <DropdownMenuItem
                          key={r.id}
                          onSelect={() => setProfileId(r.id)}
                          className="cursor-pointer items-center gap-2 py-1.5"
                        >
                          <StudentMascot
                            name={r.student}
                            seed={r.lrn}
                            character={r.mascot ?? undefined}
                            size={32}
                          />
                          <span className="flex min-w-0 flex-col items-start gap-0.5">
                            <span className="max-w-full truncate text-[13px] font-semibold text-primary">
                              {r.student}
                            </span>
                            <Pill label="LRN">{r.lrn}</Pill>
                          </span>
                        </DropdownMenuItem>
                      ))
                    )}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="dev-type">Device type</Label>
              <Select value={deviceType} onValueChange={setDeviceType}>
                <SelectTrigger id="dev-type" className={`w-full ${FIELD_CLASS}`}>
                  <SelectValue placeholder="Select device type…" />
                </SelectTrigger>
                <SelectContent>
                  {DEVICE_TYPE_OPTIONS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="dev-serial">Serial number</Label>
              <Input
                id="dev-serial"
                className={FIELD_CLASS}
                value={deviceSerial}
                onChange={(e) => {
                  setDeviceSerial(e.target.value);
                  if (issueError) setIssueError(null);
                }}
                placeholder="e.g. SN48213"
                aria-invalid={issueError ? true : undefined}
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="dev-condition">
                Condition at issuance (optional)
              </Label>
              <Input
                id="dev-condition"
                className={FIELD_CLASS}
                value={conditionNotes}
                onChange={(e) => setConditionNotes(e.target.value)}
                placeholder="e.g. New, with charger and case"
              />
            </div>

            {issueError ? (
              <p
                role="alert"
                className="text-[12px] leading-snug text-destructive"
              >
                {issueError}
              </p>
            ) : null}

            <div className="mt-auto flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2">
              <TabletSmartphone
                size={13}
                aria-hidden
                className="mt-0.5 shrink-0 text-amber-500"
              />
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                Only principal-approved cases with no device yet appear in the
                list. Issuing records the learner, device type, serial and
                condition on the register.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3">
            <Button
              type="submit"
              disabled={
                issueMutation.isPending ||
                !profileId ||
                !deviceType.trim() ||
                !deviceSerial.trim()
              }
              aria-busy={issueMutation.isPending || undefined}
              className="h-6 gap-1.5 px-2.5 text-[12px]"
            >
              {issueMutation.isPending ? (
                <>
                  <Loader2 size={12} className={styles.spin} aria-hidden />
                  <span aria-live="polite">Issuing…</span>
                </>
              ) : (
                "Issue device"
              )}
            </Button>
          </div>
        </form>
      </div>
    </SidePanel>
  );
}
