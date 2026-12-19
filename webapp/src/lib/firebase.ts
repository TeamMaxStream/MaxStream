import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database";

// Same Firebase project as the desktop, Android and TV apps so the same
// account shares watchlist, watch history and settings.
const firebaseConfig = {
  apiKey: "AIzaSyAl1ehmMvnoJ8PMeFymmq30IhGLS5_guPQ",
  authDomain: "maxstream-8effc.firebaseapp.com",
  databaseURL: "https://maxstream-8effc-default-rtdb.firebaseio.com",
  projectId: "maxstream-8effc",
  storageBucket: "maxstream-8effc.appspot.com",
  messagingSenderId: "799710852137",
  appId: "1:799710852137:web:19068a6c609e22a3649838",
  measurementId: "G-XR7XE1T7RE",
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const rtdb = getDatabase(firebaseApp);
