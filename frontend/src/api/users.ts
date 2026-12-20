import { api } from "./client";
import type { Role } from "../types";

export type UserRecord = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: Role;
  branch: number | null;
  is_active: boolean;
  date_joined: string;
  last_login: string | null;
};

export type UserPayload = {
  username?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  role?: Role;
  branch?: number | null;
  is_active?: boolean;
  password?: string;
};

export function getUsers(): Promise<UserRecord[]> {
  return api<UserRecord[]>("/users/");
}

export function createUser(body: UserPayload): Promise<UserRecord> {
  return api<UserRecord>("/users/", { method: "POST", body });
}

export function updateUser(id: number, body: UserPayload): Promise<UserRecord> {
  return api<UserRecord>(`/users/${id}/`, { method: "PATCH", body });
}
