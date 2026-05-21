export type ClockSlot = "morning" | "evening";
export type ClockStatus = "success" | "already_done" | "skipped_non_workday" | "failed" | "pending";
export type PersistedClockStatus = Exclude<ClockStatus, "pending">;
export type ClockSource = "autojs" | "manual";
export type LogLevel = "info" | "warn" | "error";

export type ExecutionLogInput = {
  level: LogLevel;
  step: string;
  message: string;
  createdAt: string;
};

export type DeviceReportInput = {
  reportId?: string;
  deviceId: string;
  date: string;
  slot: ClockSlot;
  status: PersistedClockStatus;
  occurredAt: string;
  reason?: string;
  scriptVersion?: string;
  logs: ExecutionLogInput[];
};

export type ManualRecordInput = {
  date: string;
  slot: ClockSlot;
  status: PersistedClockStatus;
  occurredAt: string;
  note: string;
};
