export interface AuthUser {
  id: string;
  name: string;
  email: string;
  photoURL: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
}
