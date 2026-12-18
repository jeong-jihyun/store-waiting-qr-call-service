"use client";
// Firebase 웹 설정(공개 값). 설정이 없으면 체험판(브라우저 저장)으로 동작한다.
import { FirebaseApp, getApps, initializeApp } from "firebase/app";
import { Auth, getAuth } from "firebase/auth";
import { Firestore, getFirestore } from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

// 설정이 모두 끝난 뒤 NEXT_PUBLIC_DATA_MODE=live 로 켠다(그 전까지는 체험판 유지)
export const LIVE = process.env.NEXT_PUBLIC_DATA_MODE === "live" && !!(config.apiKey && config.projectId);

let app: FirebaseApp | null = null;
function fbApp() {
  if (!LIVE) throw new Error("Firebase 설정이 없어요.");
  return (app ??= getApps()[0] ?? initializeApp(config));
}
export const fbAuth = (): Auth => getAuth(fbApp());
export const fbDb = (): Firestore => getFirestore(fbApp());
