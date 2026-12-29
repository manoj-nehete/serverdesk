export type ReleaseStatus =
  | 'queued'
  | 'building'
  | 'starting'
  | 'healthy'
  | 'active'
  | 'superseded'
  | 'failed'
  | 'rolled_back';

export type JobType =
  | 'deploy_app'
  | 'rollback_app'
  | 'suspend_app'
  | 'reconcile_host'
  | 'provision_vm'
  | 'run_backup'
  | 'restore_backup';

export interface DeployAppJobPayload {
  type: 'deploy_app';
  appId: string;
  releaseId: string;
  tenantId: string;
  triggeredByUserId: string;
}

export interface RollbackAppJobPayload {
  type: 'rollback_app';
  appId: string;
  targetReleaseId: string;
  tenantId: string;
  triggeredByUserId: string;
}

export interface SuspendAppJobPayload {
  type: 'suspend_app';
  appId: string;
  tenantId: string;
  reason: string;
}

export interface ProvisionVmJobPayload {
  type: 'provision_vm';
  vmPoolId: string;
  hostId: string;
  vmName: string;
}

export interface BackupJobPayload {
  type: 'run_backup';
  backupId: string;
  scope: 'panel' | 'app';
  appId?: string;
}

export interface RestoreBackupJobPayload {
  type: 'restore_backup';
  backupId: string;
}

export type WorkerJobPayload =
  | DeployAppJobPayload
  | RollbackAppJobPayload
  | SuspendAppJobPayload
  | ProvisionVmJobPayload
  | BackupJobPayload
  | RestoreBackupJobPayload;

export interface LogStreamEvent {
  releaseId: string;
  stream: 'build' | 'runtime' | 'system';
  line: string;
  timestamp: string;
}
