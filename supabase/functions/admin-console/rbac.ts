export type AccountRole = 'OWNER' | 'ADMIN' | 'CUSTOMER';

export type AdminAction =
  | 'verify-session'
  | 'overview'
  | 'create-customer'
  | 'update-user'
  | 'delete-user'
  | 'set-role'
  | 'update-config'
  | 'update-security-settings'
  | 'clear-analytics'
  | 'impersonate-preview'
  | 'user-telemetry'
  | 'revoke-session'
  | 'bi-report'
  | 'create-campaign'
  | 'delete-campaign'
  | 'record-subscription-event';

export interface ActorContext {
  userId: string;
  email: string;
  role: AccountRole;
  isOwner: boolean;
  status: 'active' | 'suspended';
  aal: string;
  mfaEnrolled: boolean;
  requireOwnerMfa: boolean;
}

export interface TargetAccountState {
  id: string;
  email: string;
  role: AccountRole;
  isOwner: boolean;
}

export interface RbacDecision {
  allowed: boolean;
  status: number;
  code?: string;
  error?: string;
}

export function checkActorSessionAccess(actor: ActorContext): RbacDecision {
  if (actor.status !== 'active') {
    return { allowed: false, status: 403, error: 'Account is suspended.' };
  }
  if (actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
    return {
      allowed: false,
      status: 403,
      error: 'Only OWNER or appointed ADMIN accounts may access the governance console.',
    };
  }
  // OWNER MUST satisfy aal2 MFA whenever MFA is required OR enrolled (zero passcode bypasses)
  if (actor.role === 'OWNER' || actor.isOwner) {
    if (!actor.mfaEnrolled && actor.requireOwnerMfa) {
      return {
        allowed: false,
        status: 403,
        code: 'MFA_ENROLLMENT_REQUIRED',
        error: 'Platform OWNER must enroll a verified TOTP authenticator before entering the console.',
      };
    }
    if (actor.aal !== 'aal2' && (actor.mfaEnrolled || actor.requireOwnerMfa)) {
      return {
        allowed: false,
        status: 403,
        code: 'MFA_REQUIRED',
        error: 'Multi-factor authentication (aal2) verification is required for OWNER access.',
      };
    }
  }
  return { allowed: true, status: 200 };
}

export function authorizeAdminAction(params: {
  actor: ActorContext;
  action: AdminAction;
  target?: TargetAccountState | null;
  requestedRole?: AccountRole;
  changingBillingOrLimits?: boolean;
}): RbacDecision {
  const sessionCheck = checkActorSessionAccess(params.actor);
  if (!sessionCheck.allowed) return sessionCheck;

  const isOwnerActor = params.actor.role === 'OWNER' && params.actor.isOwner;
  const ownerOnlyActions: AdminAction[] = [
    'create-customer',
    'delete-user',
    'set-role',
    'update-config',
    'update-security-settings',
    'clear-analytics',
    'bi-report',
    'create-campaign',
    'delete-campaign',
    'record-subscription-event',
  ];

  if (ownerOnlyActions.includes(params.action) && !isOwnerActor) {
    return {
      allowed: false,
      status: 403,
      error: 'Only the platform OWNER is authorized to perform this action.',
    };
  }

  if (params.action === 'set-role') {
    if (params.requestedRole !== 'ADMIN' && params.requestedRole !== 'CUSTOMER') {
      return {
        allowed: false,
        status: 400,
        error: 'Only ADMIN appointment or CUSTOMER demotion is permitted.',
      };
    }
    if (params.target && (params.target.isOwner || params.target.role === 'OWNER')) {
      return {
        allowed: false,
        status: 403,
        error: 'Platform OWNER privileges cannot be modified or removed.',
      };
    }
  }

  if (params.action === 'delete-user') {
    if (params.target && (params.target.isOwner || params.target.role === 'OWNER')) {
      return {
        allowed: false,
        status: 403,
        error: 'The platform OWNER account cannot be deleted.',
      };
    }
  }

  if (params.action === 'update-user') {
    if (!params.target) {
      return { allowed: false, status: 404, error: 'Target account not found.' };
    }
    if ((params.target.isOwner || params.target.role === 'OWNER') && !isOwnerActor) {
      return {
        allowed: false,
        status: 403,
        error: 'Administrators cannot modify the platform OWNER account.',
      };
    }
    if (params.target.role === 'ADMIN' && !isOwnerActor) {
      return {
        allowed: false,
        status: 403,
        error: 'Only the platform OWNER can modify another administrator.',
      };
    }
    if (params.changingBillingOrLimits && !isOwnerActor) {
      return {
        allowed: false,
        status: 403,
        error: 'Only the platform OWNER can modify subscription plans or usage limits.',
      };
    }
  }

  if (params.action === 'impersonate-preview' || params.action === 'user-telemetry') {
    if (!params.target) {
      return { allowed: false, status: 404, error: 'Target workspace not found.' };
    }
    if ((params.target.isOwner || params.target.role === 'OWNER') && !isOwnerActor) {
      return {
        allowed: false,
        status: 403,
        error: 'Administrators cannot inspect or impersonate the platform OWNER workspace.',
      };
    }
    if (params.target.role === 'ADMIN' && params.target.id !== params.actor.userId && !isOwnerActor) {
      return {
        allowed: false,
        status: 403,
        error: 'Administrators cannot inspect another administrator.',
      };
    }
  }

  return { allowed: true, status: 200 };
}
