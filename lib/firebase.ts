import { getApp, getApps, initializeApp } from "firebase/app";
import { type Analytics, getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyAv8uBDyUk3txV9owBjX6MqV-8YIcYHarg",
  authDomain: "telmo-255c5.firebaseapp.com",
  projectId: "telmo-255c5",
  storageBucket: "telmo-255c5.firebasestorage.app",
  messagingSenderId: "930567267577",
  appId: "1:930567267577:web:f51fd49ac1c63cfa4a2e28",
  measurementId: "G-3BP989QQCM",
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export async function initAnalytics(): Promise<Analytics | null> {
  if (typeof window === "undefined") {
    return null;
  }

  const supported = await isSupported();
  if (!supported) {
    return null;
  }

  return getAnalytics(app);
}
