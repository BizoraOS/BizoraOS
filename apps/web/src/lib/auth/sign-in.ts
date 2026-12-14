import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  type UserCredential,
} from "firebase/auth";
import { auth } from "@/lib/firebase";

/*
 * The supported sign-in methods: email/password and Google. Each resolves once Firebase
 * has signed the user in; AuthProvider picks the user up from there. After sign-in, call
 * GET /v1/me (getMe in @/lib/api/me), which creates users/{uid} the first time.
 * Errors are Firebase AuthErrors (e.g. "auth/invalid-credential"); forms map them to
 * messages.
 */

export function signInWithEmail(
  email: string,
  password: string,
): Promise<UserCredential> {
  return signInWithEmailAndPassword(auth, email, password);
}

/** Creates the account and sends the verification email (/verify-email). */
export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<UserCredential> {
  const credential = await createUserWithEmailAndPassword(
    auth,
    email,
    password,
  );
  await sendEmailVerification(credential.user);
  return credential;
}

export function signInWithGoogle(): Promise<UserCredential> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return signInWithPopup(auth, provider);
}

export function sendPasswordReset(email: string): Promise<void> {
  return sendPasswordResetEmail(auth, email);
}
