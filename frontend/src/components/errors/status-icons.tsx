import type { ComponentType } from "react";
import {
  AlertTriangle,
  Clock,
  Hourglass,
  SearchX,
  ServerCrash,
  ShieldAlert,
  WifiOff,
} from "lucide-react";
import type { StatusCode } from "@/lib/errors/status";

type StatusIcon = ComponentType<{ className?: string; size?: number | string }>;

export const STATUS_ICONS: Record<StatusCode, StatusIcon> = {
  "401": Clock,
  "403": ShieldAlert,
  "404": SearchX,
  "429": Hourglass,
  "500": ServerCrash,
  offline: WifiOff,
  generic: AlertTriangle,
};

/** Short, friendly chip label — never the raw HTTP code. */
export const STATUS_LABELS: Record<StatusCode, string> = {
  "401": "Sign-in",
  "403": "Access",
  "404": "Not found",
  "429": "Please wait",
  "500": "Server",
  offline: "Connection",
  generic: "Problem",
};
