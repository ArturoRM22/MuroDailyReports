export type Role = "owner" | "employee";

// Mirrors SelfSerializer (GET /api/users/me/ and POST /api/auth/login/).
export type User = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: Role;
  branch: number | null; // null = owner (all branches)
};