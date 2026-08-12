import type { ProjectStatus, UserRole } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import {
  formatChainageRange,
  isChainageRangeValid,
  normalizeChainage,
} from "@/utils/chainage";

export const PROJECT_EDITOR_ROLES: UserRole[] = ["ADMIN", "PROJECT_MANAGER"];
export const ASSIGNABLE_PROJECT_ROLES: UserRole[] = ["SITE_ENGINEER", "LAB_TECHNICIAN"];

export function canEditProjects(user: SessionUser): boolean {
  return PROJECT_EDITOR_ROLES.includes(user.role);
}

export type ProjectInput = {
  roadName?: string;
  contractorName?: string;
  chainageFrom?: string;
  chainageTo?: string;
  status?: ProjectStatus;
  assigneeIds?: string[];
};

export function validateProjectInput(input: ProjectInput, { partial = false } = {}) {
  const errors: string[] = [];

  if (!partial || input.roadName !== undefined) {
    if (!input.roadName?.trim()) errors.push("Road name is required");
  }
  if (!partial || input.contractorName !== undefined) {
    if (!input.contractorName?.trim()) errors.push("Contractor name is required");
  }

  let chainageFrom = input.chainageFrom;
  let chainageTo = input.chainageTo;

  if (!partial || chainageFrom !== undefined) {
    if (!chainageFrom?.trim()) {
      errors.push("Chainage from is required");
    } else {
      const normalized = normalizeChainage(chainageFrom);
      if (!normalized) errors.push('Chainage from must look like "0+000"');
      else chainageFrom = normalized;
    }
  }

  if (!partial || chainageTo !== undefined) {
    if (!chainageTo?.trim()) {
      errors.push("Chainage to is required");
    } else {
      const normalized = normalizeChainage(chainageTo);
      if (!normalized) errors.push('Chainage to must look like "5+200"');
      else chainageTo = normalized;
    }
  }

  if (chainageFrom && chainageTo && !isChainageRangeValid(chainageFrom, chainageTo)) {
    errors.push("Chainage from must be less than or equal to chainage to");
  }

  if (input.status !== undefined) {
    const allowed: ProjectStatus[] = ["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"];
    if (!allowed.includes(input.status)) errors.push("Invalid project status");
  }

  return {
    errors,
    data:
      errors.length === 0
        ? {
            roadName: input.roadName?.trim(),
            contractorName: input.contractorName?.trim(),
            chainageFrom,
            chainageTo,
            status: input.status,
            assigneeIds: input.assigneeIds,
          }
        : null,
  };
}

export function serializeProject<
  T extends {
    id: string;
    roadName: string;
    contractorName: string;
    chainageFrom: string;
    chainageTo: string;
    status: ProjectStatus;
    createdAt: Date;
    assignments?: Array<{
      id: string;
      userId: string;
      assignedAt: Date;
      user: { id: string; name: string; email: string; role: UserRole };
    }>;
    _count?: { testResults?: number };
  },
>(project: T) {
  return {
    id: project.id,
    roadName: project.roadName,
    contractorName: project.contractorName,
    chainageFrom: project.chainageFrom,
    chainageTo: project.chainageTo,
    chainageLabel: formatChainageRange(project.chainageFrom, project.chainageTo),
    status: project.status,
    createdAt: project.createdAt,
    assignments: (project.assignments ?? []).map((a) => ({
      id: a.id,
      userId: a.userId,
      assignedAt: a.assignedAt,
      user: a.user,
    })),
    testResultCount: project._count?.testResults ?? 0,
  };
}
