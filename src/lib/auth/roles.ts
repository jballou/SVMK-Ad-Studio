export type Role = "admin" | "contributor" | "viewer";
export const ROLES: Role[] = ["viewer", "contributor", "admin"];
export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", contributor: "Contributor", viewer: "Viewer" };
const RANK: Record<Role, number> = { viewer: 0, contributor: 1, admin: 2 };

/** Admins to start with: they exist from the first sign-in even before anyone has changed a role. */
export const SEED_ADMINS = [
  "agerrity@surveymonkey.com", "jballou@surveymonkey.com", "tpadilla@surveymonkey.com", "ttran@surveymonkey.com",
  "bricem@surveymonkey.com", "lvazir@surveymonkey.com", "aviquez@surveymonkey.com",
];

export const atLeast = (have: Role | undefined, need: Role) => !!have && RANK[have] >= RANK[need];
export const isRole = (v: unknown): v is Role => v === "admin" || v === "contributor" || v === "viewer";
