export type WorkspaceAuthorizations = {
  research: boolean
  external: boolean
  student: boolean
}

export const canReviewResearch = (authorizations: Pick<WorkspaceAuthorizations, 'research'>) => authorizations.research
export const canProcessExternally = (authorizations: Pick<WorkspaceAuthorizations, 'research' | 'external'>) =>
  authorizations.research && authorizations.external
export const canDiscloseToStudents = (authorizations: Pick<WorkspaceAuthorizations, 'research' | 'student'>) =>
  authorizations.research && authorizations.student
