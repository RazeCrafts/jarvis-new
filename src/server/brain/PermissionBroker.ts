import type { PermissionLevel, TaskStep, UserSettings } from '../../shared/types.ts';

export interface PermissionDecision {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
}

export class PermissionBroker {
  evaluateStep(step: TaskStep, settings: UserSettings): PermissionDecision {
    if (step.approved === true) {
      return {
        allowed: true,
        requiresApproval: false,
        reason: `Explicitly approved by user (${step.permissionLevel}).`,
      };
    }

    const level: PermissionLevel = step.permissionLevel;
    const strict = settings.approvalMode === 'strict';

    if (level === 'explicit_confirmation') {
      return {
        allowed: false,
        requiresApproval: true,
        reason: 'This step modifies workspace state and requires explicit user confirmation.',
      };
    }

    if (level === 'approved_execution') {
      if (strict || step.requiresApproval) {
        return {
          allowed: false,
          requiresApproval: true,
          reason:
            strict
              ? 'Strict approval mode requires confirmation before creating artifacts or executing changes.'
              : 'Step flagged for user approval before execution.',
        };
      }
      return {
        allowed: true,
        requiresApproval: false,
        reason: 'Allowed under balanced execution policy.',
      };
    }

    if (level === 'prepare_only') {
      if (strict) {
        return {
          allowed: false,
          requiresApproval: true,
          reason: 'Strict approval mode requires confirmation for preparation steps.',
        };
      }
      return {
        allowed: true,
        requiresApproval: false,
        reason: 'Prepare-only operation permitted.',
      };
    }

    // read_only
    return {
      allowed: true,
      requiresApproval: false,
      reason: 'Read-only operation permitted automatically.',
    };
  }
}
