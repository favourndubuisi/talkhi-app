import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCAj2-oNtHbdeSimu9-jabsXi2FcaqLlyk",
  authDomain: "talkhi.firebaseapp.com",
  projectId: "talkhi",
  storageBucket: "talkhi.firebasestorage.app",
  messagingSenderId: "1019957749023",
  appId: "1:1019957749023:web:3a6b5d4bdb594873ea7c2a",
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };

